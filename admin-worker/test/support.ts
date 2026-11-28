/** Shared test setup: a fake Access team with its own signing key, and a
 * fake database that records every query. */

import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import type { Deps, Env } from "../src/app";
import type { Row } from "../src/db";

export const env: Env = {
  TEAM_DOMAIN: "https://kidnews-test.cloudflareaccess.com",
  POLICY_AUD: "aud-tag-test",
  ALLOWED_EMAIL: "owner@example.com",
  ADMIN_DATABASE_URL: "postgres://not-used-in-tests",
  REPO: "zeusydev-lang/kidnews-pipeline",
  WORKFLOW: "daily.yml",
  REF: "main",
  DATABASE_LABEL: "test",
};

const pair = await generateKeyPair("RS256");
const keys = createLocalJWKSet({
  keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" }],
});

export const validToken = await new SignJWT({ email: env.ALLOWED_EMAIL })
  .setProtectedHeader({ alg: "RS256", kid: "k1" })
  .setIssuer(env.TEAM_DOMAIN)
  .setAudience(env.POLICY_AUD)
  .setIssuedAt()
  .setExpirationTime("1h")
  .sign(pair.privateKey);

export const ORIGIN = "https://kidnews-admin.example.workers.dev";

export function signedIn(path: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  headers.set("Cf-Access-Jwt-Assertion", validToken);
  return new Request(`${ORIGIN}${path}`, { ...init, headers });
}

export interface FakeDb {
  deps: Deps;
  calls: { text: string; params: unknown[] }[];
}

/** answer(text, params) decides what each query returns. */
export function fakeDb(answer: (text: string, params: unknown[]) => Row[] = () => []): FakeDb {
  const calls: FakeDb["calls"] = [];
  return {
    calls,
    deps: {
      keys,
      db: () => async (text, params = []) => {
        calls.push({ text, params });
        return answer(text, params);
      },
    },
  };
}

export const STORY: Row = {
  id: "42",
  status: "draft",
  kid_title: "Glaciers on the move",
  title: "Retreat of the Columbia Glacier",
  topic: "Ice and snow",
  reading_level: "7.1",
  model: "claude-sonnet-5-5",
  prompt_version: "v3",
  summary: "A glacier in Alaska is shrinking.",
  body: "First paragraph.\n\nSecond paragraph.",
  concepts: [{ name: "Glacier", explanation: "A river of ice." }],
  glossary: [{ term: "Calving", definition: "Ice breaking off." }],
  questions: [
    {
      prompt: "Where is the glacier?",
      options: ["Alaska", "Peru", "Norway", "Chile"],
      correct_index: 0,
      explanation: "The story says Alaska.",
    },
  ],
  source_url: "https://science.nasa.gov/earth/earth-observatory/columbia",
  publisher_name: "NASA Earth Observatory",
  published_on: new Date("2026-11-20T00:00:00Z"),
  author: "Jane Doe",
  image_url: "https://assets.science.nasa.gov/columbia.jpg",
  image_alt: "A glacier meeting the sea",
  image_credit: "NASA Earth Observatory",
  source_text: "Original article text.",
  fetched_on: new Date("2026-11-21T12:20:00Z"),
  approved_at: null,
  published_at: null,
  review_notes: null,
};
