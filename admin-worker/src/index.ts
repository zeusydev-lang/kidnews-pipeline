/**
 * Hosted admin page for KidNews (issue #11).
 *
 * Behind Cloudflare Access, and every request is checked again here
 * (src/access.ts). Logs: npx wrangler tail kidnews-admin
 */

import { accessKeys } from "./access";
import { handle, type Env } from "./app";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env, accessKeys(env));
  },
};
