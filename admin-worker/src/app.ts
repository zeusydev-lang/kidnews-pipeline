/** Request handling, kept out of index.ts: the Workers runtime treats every
 * named export of the entry module as a handler. */

import type { JWTVerifyGetKey } from "jose";
import { verifyAccess, type AccessEnv } from "./access";
import { htmlResponse, secure, text } from "./http";

export type Env = AccessEnv; // grows in later parts (database, GitHub)

export async function handle(
  request: Request,
  env: Env,
  keys: JWTVerifyGetKey,
): Promise<Response> {
  // Access check first, before anything else runs.
  const email = await verifyAccess(request, env, keys);
  if (email === null) return secure(text("Forbidden.", 403));

  const url = new URL(request.url);
  if (request.method !== "GET") return secure(text("Method not allowed.", 405));
  if (url.pathname !== "/") return secure(text("Not found.", 404));

  // Placeholder until the review pages land (part 2 of 4 for #11).
  return secure(
    htmlResponse(
      `<!doctype html><meta charset="utf-8">` +
        `<meta name="viewport" content="width=device-width, initial-scale=1">` +
        `<title>KidNews admin</title>` +
        `<p>Signed in. The review pages are coming next.</p>`,
    ),
  );
}
