/** Request handling, kept out of index.ts: the Workers runtime treats every
 * named export of the entry module as a handler. */

import type { JWTVerifyGetKey } from "jose";
import { verifyAccess, type AccessEnv } from "./access";
import { getEvalResults, getStory, listStories, STATUSES, type Query } from "./db";
import { htmlResponse, secure, text } from "./http";
import { listPage, notFoundPage, storyPage, type PageContext } from "./pages";

export interface Env extends AccessEnv {
  ADMIN_DATABASE_URL: string; // secret: the kidnews_admin login
  DATABASE_LABEL?: string; // secret: "production" or "test", shown in the header
}

export interface Deps {
  keys: JWTVerifyGetKey; // Access public keys
  db: () => Query; // created on first use, so a 403 never touches the database
}

const STORY_PATH = /^\/stories\/(\d{1,15})$/;

function redirect(location: string): Response {
  return new Response(null, { status: 303, headers: { Location: location } });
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

  if (request.method !== "GET") return text("Method not allowed.", 405);

  if (url.pathname === "/") return redirect("/stories?status=draft");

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
