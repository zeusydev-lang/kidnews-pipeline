/** Request handling, kept out of index.ts: the Workers runtime treats every
 * named export of the entry module as a handler. */

import type { JWTVerifyGetKey } from "jose";
import { verifyAccess, type AccessEnv } from "./access";
import {
  approve,
  getEvalResults,
  getStory,
  InvalidStatusChange,
  listStories,
  reject,
  STATUSES,
  StoryNotFound,
  type Query,
} from "./db";
import { actionsUrl, dispatchPublish, publishConfigured, PublishFailed, type GitHubEnv } from "./github";
import { htmlResponse, secure, text } from "./http";
import { confirmRejectPage, listPage, notFoundPage, storyPage, type PageContext } from "./pages";

export interface Env extends AccessEnv, GitHubEnv {
  ADMIN_DATABASE_URL: string; // secret: the kidnews_admin login
  DATABASE_LABEL?: string; // secret: "production" or "test", shown in the header
}

export interface Deps {
  keys: JWTVerifyGetKey; // Access public keys
  db: () => Query; // created on first use, so a 403 never touches the database
}

const STORY_PATH = /^\/stories\/(\d{1,15})$/;
const ACTION_PATH = /^\/stories\/(\d{1,15})\/(approve|reject)$/;
const MAX_FORM_BYTES = 16 * 1024;

function redirect(path: string, params: Record<string, string> = {}): Response {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  return new Response(null, {
    status: 303,
    headers: { Location: query ? `${path}?${query}` : path },
  });
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  // Access check first, before anything else runs.
  const email = await verifyAccess(request, env, deps.keys);
  if (email === null) return secure(text("Forbidden.", 403));

  try {
    return secure(await route(request, env, deps));
  } catch (err) {
    // Name only: messages from the driver could include query details.
    console.error(`Request failed: ${(err as Error)?.name ?? "error"}`);
    return secure(text("Something went wrong talking to the database. Try again.", 500));
  }
}

async function route(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const ctx: PageContext = {
    databaseLabel: (env.DATABASE_LABEL ?? "").trim().toLowerCase(),
    msg: url.searchParams.get("msg") ?? "",
    error: url.searchParams.get("error") ?? "",
  };
  if (canPublish(env, ctx)) ctx.actionsUrl = actionsUrl(env);

  if (request.method === "POST") return post(request, url, env, deps, ctx);
  if (request.method !== "GET") return text("Method not allowed.", 405);

  if (url.pathname === "/") return redirect("/stories", { status: "draft" });

  if (url.pathname === "/stories") {
    const asked = url.searchParams.get("status") ?? "draft";
    const status = asked === "all" || (STATUSES as readonly string[]).includes(asked) ? asked : "draft";
    return htmlResponse(listPage(await listStories(deps.db()), status, ctx));
  }

  const match = STORY_PATH.exec(url.pathname);
  if (match) {
    const id = Number(match[1]);
    const db = deps.db();
    const story = await getStory(db, id);
    if (!story) return htmlResponse(notFoundPage(`No story ${id}.`, ctx), 404);
    return htmlResponse(storyPage(story, await getEvalResults(db, id), ctx));
  }

  return text("Not found.", 404);
}

/** The publish job on GitHub always uses the production database, so
 * "Publish now" only makes sense when this page shows production too. */
function canPublish(env: Env, ctx: PageContext): boolean {
  return publishConfigured(env) && ctx.databaseLabel === "production";
}

/** True when the POST comes from this site's own pages. Browsers set the
 * Origin header; when it is "null" (some privacy settings) or missing, they
 * still set Sec-Fetch-Site, which pages can't change. */
function sameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get("Origin");
  if (origin === url.origin) return true;
  if (origin !== null && origin !== "null") return false;
  return request.headers.get("Sec-Fetch-Site") === "same-origin";
}

/** Changes only happen here, on POST, and only from this site's own forms. */
async function post(
  request: Request,
  url: URL,
  env: Env,
  deps: Deps,
  ctx: PageContext,
): Promise<Response> {
  // Blocks other websites from submitting forms with your Access session (CSRF).
  if (!sameOrigin(request, url)) return text("Forbidden: wrong origin.", 403);

  if (url.pathname === "/publish") {
    if (publishConfigured(env) && !canPublish(env, ctx)) {
      return redirect("/stories", {
        status: "approved",
        error:
          "Publish now only works when this page uses the production database: " +
          "the publish job always publishes production.",
      });
    }
    try {
      await dispatchPublish(env);
    } catch (err) {
      if (err instanceof PublishFailed) return redirect("/stories", { status: "approved", error: err.message });
      throw err;
    }
    return redirect("/stories", {
      status: "approved",
      msg: "Publish job started. The site updates in a few minutes.",
    });
  }

  const match = ACTION_PATH.exec(url.pathname);
  if (!match) return text("Not found.", 404);
  const id = Number(match[1]);
  const action = match[2];

  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_FORM_BYTES) {
    return text("Form too large.", 413);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return text("Bad form.", 400);
  }
  const back = `/stories/${id}`;
  const db = deps.db();

  try {
    if (action === "approve") {
      await approve(db, id);
      return redirect("/stories", {
        status: "draft",
        msg: `Approved story ${id}. It goes live on the next daily run.`,
      });
    }

    const reason = String(form.get("reason") ?? "").trim();
    if (!reason) return redirect(back, { error: "Please write a reason before rejecting." });
    if (form.get("confirm") !== "yes") {
      const story = await getStory(db, id);
      if (!story) return htmlResponse(notFoundPage(`No story ${id}.`, ctx), 404);
      if (story.status !== "draft") {
        return redirect(back, { error: `Can't reject story ${id}: it is ${story.status}.` });
      }
      return htmlResponse(confirmRejectPage(story, reason, ctx));
    }
    await reject(db, id, reason);
    return redirect("/stories", { status: "draft", msg: `Rejected story ${id}.` });
  } catch (err) {
    if (err instanceof StoryNotFound) return htmlResponse(notFoundPage(err.message, ctx), 404);
    if (err instanceof InvalidStatusChange || err instanceof RangeError) {
      return redirect(back, { error: err.message });
    }
    throw err;
  }
}
