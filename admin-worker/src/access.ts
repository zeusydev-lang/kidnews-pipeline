/** Checks the Cloudflare Access token on every request.
 *
 * Access adds a signed JWT in the Cf-Access-Jwt-Assertion header after you
 * sign in. We verify its signature against the team's public keys, its
 * issuer (team domain), audience (this application) and expiry, and that the
 * email in it is the one allowed email. Anything else fails closed.
 * https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
 */

import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface AccessEnv {
  TEAM_DOMAIN: string; // https://<team>.cloudflareaccess.com
  POLICY_AUD: string; // Access application audience tag
  ALLOWED_EMAIL: string; // secret
}

const HEADER = "Cf-Access-Jwt-Assertion";

function teamDomain(env: AccessEnv): string {
  return (env.TEAM_DOMAIN ?? "").trim().replace(/\/+$/, "");
}

let cached: { domain: string; keys: JWTVerifyGetKey } | undefined;

/** The team's public signing keys, fetched once per Worker instance and
 * refreshed by jose when Access rotates them. */
export function accessKeys(env: AccessEnv): JWTVerifyGetKey {
  const domain = teamDomain(env);
  if (cached?.domain !== domain) {
    cached = { domain, keys: createRemoteJWKSet(new URL(`${domain}/cdn-cgi/access/certs`)) };
  }
  return cached.keys;
}

/** The signed-in email if the request carries a valid Access token for the
 * allowed email, otherwise null. Never throws. */
export async function verifyAccess(
  request: Request,
  env: AccessEnv,
  keys: JWTVerifyGetKey,
): Promise<string | null> {
  const token = request.headers.get(HEADER);
  const domain = teamDomain(env);
  const audience = (env.POLICY_AUD ?? "").trim();
  const allowed = (env.ALLOWED_EMAIL ?? "").trim().toLowerCase();
  if (!token || !domain.startsWith("https://") || !audience || !allowed) return null;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: domain,
      audience,
      algorithms: ["RS256"],
    });
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    return email === allowed ? email : null;
  } catch {
    return null;
  }
}
