/**
 * Hosted admin page for KidNews (issue #11).
 *
 * Behind Cloudflare Access, and every request is checked again here
 * (src/access.ts). Logs: npx wrangler tail kidnews-admin
 */

import { accessKeys } from "./access";
import { handle, type Env } from "./app";
import { neonQuery, type Query } from "./db";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    let query: Query | undefined;
    return handle(request, env, {
      keys: accessKeys(env),
      db: () => (query ??= neonQuery(env.ADMIN_DATABASE_URL)),
    });
  },
};
