import { beforeAll, describe, expect, it } from "vitest";
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWTVerifyGetKey,
  type CryptoKey,
} from "jose";
import { handle, type Deps, type Env } from "../src/app";
import { verifyAccess } from "../src/access";

const env: Env = {
  TEAM_DOMAIN: "https://kidnews-test.cloudflareaccess.com",
  POLICY_AUD: "aud-tag-test",
  ALLOWED_EMAIL: "owner@example.com",
  ADMIN_DATABASE_URL: "postgres://not-used-in-tests",
  REPO: "zeusydev-lang/kidnews-pipeline",
  WORKFLOW: "daily.yml",
  REF: "main",
};

let keys: JWTVerifyGetKey;
let dbUsed = false;
const deps = (): Deps => ({
  keys,
  db: () => {
    dbUsed = true;
    return async () => [];
  },
});
let accessKey: CryptoKey;
let otherKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  accessKey = pair.privateKey;
  otherKey = (await generateKeyPair("RS256")).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" };
  keys = createLocalJWKSet({ keys: [jwk] });
});

type Claims = { iss?: string; aud?: string; email?: string; exp?: number };

async function token(claims: Claims = {}, key: CryptoKey = accessKey): Promise<string> {
  const { iss = env.TEAM_DOMAIN, aud = env.POLICY_AUD, email = "owner@example.com" } = claims;
  return new SignJWT({ email })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(iss)
    .setAudience(aud)
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? "1h")
    .sign(key);
}

function request(jwt?: string, path = "/", method = "GET"): Request {
  const headers = new Headers();
  if (jwt !== undefined) headers.set("Cf-Access-Jwt-Assertion", jwt);
  return new Request(`https://kidnews-admin.example.workers.dev${path}`, { method, headers });
}

function b64url(value: object): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

describe("verifyAccess", () => {
  it("accepts a valid token for the allowed email", async () => {
    expect(await verifyAccess(request(await token()), env, keys)).toBe("owner@example.com");
  });

  it("ignores email case and a trailing slash on the team domain", async () => {
    const jwt = await token({ email: "Owner@Example.com" });
    const loose = { ...env, TEAM_DOMAIN: `${env.TEAM_DOMAIN}/` };
    expect(await verifyAccess(request(jwt), loose, keys)).toBe("owner@example.com");
  });

  it("rejects a missing header", async () => {
    expect(await verifyAccess(request(), env, keys)).toBeNull();
  });

  it("rejects garbage in the header", async () => {
    expect(await verifyAccess(request("not-a-jwt"), env, keys)).toBeNull();
  });

  it("rejects a token signed by another key (forged)", async () => {
    expect(await verifyAccess(request(await token({}, otherKey)), env, keys)).toBeNull();
  });

  it("rejects an unsigned token (alg none)", async () => {
    const now = Math.floor(Date.now() / 1000);
    const unsigned =
      `${b64url({ alg: "none", typ: "JWT" })}.` +
      `${b64url({ iss: env.TEAM_DOMAIN, aud: env.POLICY_AUD, email: "owner@example.com", exp: now + 3600 })}.`;
    expect(await verifyAccess(request(unsigned), env, keys)).toBeNull();
  });

  it("rejects the wrong audience (another Access app)", async () => {
    expect(await verifyAccess(request(await token({ aud: "other-app" })), env, keys)).toBeNull();
  });

  it("rejects the wrong issuer (another team)", async () => {
    const jwt = await token({ iss: "https://attacker.cloudflareaccess.com" });
    expect(await verifyAccess(request(jwt), env, keys)).toBeNull();
  });

  it("rejects an expired token", async () => {
    const jwt = await token({ exp: Math.floor(Date.now() / 1000) - 600 });
    expect(await verifyAccess(request(jwt), env, keys)).toBeNull();
  });

  it("rejects another email, even with a valid token", async () => {
    expect(await verifyAccess(request(await token({ email: "someone@else.com" })), env, keys)).toBeNull();
  });

  it.each(["TEAM_DOMAIN", "POLICY_AUD", "ALLOWED_EMAIL"] as const)(
    "fails closed when %s is not set",
    async (name) => {
      const jwt = await token();
      expect(await verifyAccess(request(jwt), { ...env, [name]: "" }, keys)).toBeNull();
    },
  );
});

describe("handle", () => {
  it("returns 403 without a valid token, on every path and method", async () => {
    for (const [path, method] of [["/", "GET"], ["/stories", "GET"], ["/stories/1/approve", "POST"]]) {
      const r = await handle(request(undefined, path, method), env, deps());
      expect(r.status).toBe(403);
      expect(await r.text()).toBe("Forbidden.");
    }
    expect(dbUsed).toBe(false);
  });

  it("lets a valid token through", async () => {
    const r = await handle(request(await token(), "/stories"), env, deps());
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toContain("text/html");
  });

  it("sets the security headers on every response", async () => {
    for (const r of [
      await handle(request(), env, deps()),
      await handle(request(await token()), env, deps()),
      await handle(request(await token(), "/nope"), env, deps()),
    ]) {
      expect(r.headers.get("Cache-Control")).toBe("no-store");
      expect(r.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
      expect(r.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
      expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(r.headers.get("Referrer-Policy")).toBe("no-referrer");
    }
  });

  it("404s unknown paths and 405s other methods, after the Access check", async () => {
    expect((await handle(request(await token(), "/nope"), env, deps())).status).toBe(404);
    expect((await handle(request(await token(), "/", "PUT"), env, deps())).status).toBe(405);
  });
});
