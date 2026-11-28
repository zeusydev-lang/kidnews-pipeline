import { describe, expect, it } from "vitest";
import { handle } from "../src/app";
import type { Row } from "../src/db";
import { storyPage } from "../src/pages";
import { env, fakeDb, ORIGIN, signedIn, STORY } from "./support";

function postForm(
  path: string,
  fields: Record<string, string>,
  origin: string | null = ORIGIN,
  fetchSite?: string,
): Request {
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
  if (origin !== null) headers.Origin = origin;
  if (fetchSite) headers["Sec-Fetch-Site"] = fetchSite;
  return signedIn(path, { method: "POST", headers, body: new URLSearchParams(fields).toString() });
}

/** A database where story 42 has the given status. Updates only succeed on drafts. */
function storyDb(status = "draft") {
  return fakeDb((text) => {
    if (text.startsWith("update")) return status === "draft" ? [{ id: "42" }] : [];
    if (text.startsWith("select status")) return [{ status }];
    if (text.includes("eval_runs")) return [];
    return [{ ...STORY, status }];
  });
}

const writes = (db: ReturnType<typeof fakeDb>) => db.calls.filter((c) => c.text.startsWith("update"));

describe("origin check", () => {
  it.each([
    ["missing", null],
    ["another site", "https://evil.example.com"],
    ["http instead of https", ORIGIN.replace("https:", "http:")],
    ["null (sandboxed iframe)", "null"],
  ])("refuses a POST with %s Origin and changes nothing", async (_name, origin) => {
    const db = storyDb();
    for (const action of ["approve", "reject"]) {
      const r = await handle(postForm(`/stories/42/${action}`, { reason: "x", confirm: "yes" }, origin), env, db.deps);
      expect(r.status).toBe(403);
    }
    expect(db.calls).toHaveLength(0);
  });

  it.each([
    ["null", "same-origin"],
    [null, "same-origin"],
  ])("accepts Origin %s when the browser says Sec-Fetch-Site: same-origin", async (origin, site) => {
    // What a real browser sent when the page had Referrer-Policy: no-referrer.
    const db = storyDb();
    const r = await handle(postForm("/stories/42/approve", {}, origin, site), env, db.deps);
    expect(r.status).toBe(303);
    expect(writes(db)).toHaveLength(1);
  });

  it.each([
    ["null", "cross-site"],
    ["null", "same-site"],
    [null, "none"],
    ["https://evil.example.com", "same-origin"],
  ])("refuses Origin %s with Sec-Fetch-Site %s", async (origin, site) => {
    const db = storyDb();
    const r = await handle(postForm("/stories/42/approve", {}, origin, site), env, db.deps);
    expect(r.status).toBe(403);
    expect(db.calls).toHaveLength(0);
  });

  it("pages ask browsers to send the origin on their own forms", () => {
    expect(storyPage(STORY as Row, [], { databaseLabel: "test" })).toContain(
      '<meta name="referrer" content="same-origin">',
    );
  });

  it("still needs Access first", async () => {
    const db = storyDb();
    const r = await handle(
      new Request(`${ORIGIN}/stories/42/approve`, { method: "POST", headers: { Origin: ORIGIN } }),
      env,
      db.deps,
    );
    expect(r.status).toBe(403);
    expect(db.calls).toHaveLength(0);
  });
});

describe("approve", () => {
  it("approves a draft and goes back to the drafts list", async () => {
    const db = storyDb();
    const r = await handle(postForm("/stories/42/approve", {}), env, db.deps);
    expect(r.status).toBe(303);
    const location = new URL(r.headers.get("Location")!, ORIGIN);
    expect(location.pathname).toBe("/stories");
    expect(location.searchParams.get("msg")).toBe("Approved story 42. It goes live on the next daily run.");
    expect(writes(db)).toEqual([
      {
        text: "update stories set status = 'approved' where id = $1 and status = 'draft' returning id",
        params: [42],
      },
    ]);
  });

  it("explains when the story isn't a draft", async () => {
    const r = await handle(postForm("/stories/42/approve", {}), env, storyDb("published").deps);
    const location = new URL(r.headers.get("Location")!, ORIGIN);
    expect(location.pathname).toBe("/stories/42");
    expect(location.searchParams.get("error")).toBe("Can't approve story 42: it is published.");
  });

  it("explains a failed database check (missing content)", async () => {
    const db = fakeDb((text) => {
      if (text.startsWith("update")) throw Object.assign(new Error("check"), { code: "23514" });
      return [];
    });
    const r = await handle(postForm("/stories/42/approve", {}), env, db.deps);
    expect(new URL(r.headers.get("Location")!, ORIGIN).searchParams.get("error")).toBe(
      "Story 42 is missing content needed to approve.",
    );
  });

  it("404s a missing story", async () => {
    const db = fakeDb(() => []);
    const r = await handle(postForm("/stories/999/approve", {}), env, db.deps);
    expect(r.status).toBe(404);
    expect(await r.text()).toContain("No story 999.");
  });
});

describe("reject", () => {
  it("needs a reason", async () => {
    const db = storyDb();
    for (const reason of ["", "   "]) {
      const r = await handle(postForm("/stories/42/reject", { reason, confirm: "yes" }), env, db.deps);
      expect(new URL(r.headers.get("Location")!, ORIGIN).searchParams.get("error")).toBe(
        "Please write a reason before rejecting.",
      );
    }
    expect(writes(db)).toHaveLength(0);
  });

  it("asks to confirm first, and changes nothing", async () => {
    const db = storyDb();
    const r = await handle(postForm("/stories/42/reject", { reason: "Quiz Q3 <off>" }), env, db.deps);
    expect(r.status).toBe(200);
    const page = await r.text();
    expect(page).toContain("Reject “Glaciers on the move”?");
    expect(page).toContain('name="confirm" value="yes"');
    expect(page).toContain('name="reason" value="Quiz Q3 &lt;off&gt;"');
    expect(writes(db)).toHaveLength(0);
  });

  it("doesn't offer to confirm when the story isn't a draft", async () => {
    const r = await handle(postForm("/stories/42/reject", { reason: "x" }), env, storyDb("approved").deps);
    expect(new URL(r.headers.get("Location")!, ORIGIN).searchParams.get("error")).toBe(
      "Can't reject story 42: it is approved.",
    );
  });

  it("rejects after confirming, saving the trimmed reason", async () => {
    const db = storyDb();
    const r = await handle(
      postForm("/stories/42/reject", { reason: "  Quiz Q3 isn't in the story  ", confirm: "yes" }),
      env,
      db.deps,
    );
    expect(r.status).toBe(303);
    expect(new URL(r.headers.get("Location")!, ORIGIN).searchParams.get("msg")).toBe("Rejected story 42.");
    expect(writes(db)).toHaveLength(1);
    expect(writes(db)[0].params).toEqual(["Quiz Q3 isn't in the story", 42]);
  });

  it("refuses a very long reason", async () => {
    const db = storyDb();
    const r = await handle(postForm("/stories/42/reject", { reason: "x".repeat(2001), confirm: "yes" }), env, db.deps);
    expect(new URL(r.headers.get("Location")!, ORIGIN).searchParams.get("error")).toContain("under 2000");
    expect(writes(db)).toHaveLength(0);
  });
});

describe("other POSTs", () => {
  it("404 on unknown actions and paths", async () => {
    const db = storyDb();
    for (const path of ["/stories/42/publish", "/stories/42", "/stories/abc/approve", "/"]) {
      expect((await handle(postForm(path, {}), env, db.deps)).status).toBe(404);
    }
    expect(db.calls).toHaveLength(0);
  });

  it("413 on a huge form", async () => {
    const r = await handle(
      signedIn("/stories/42/reject", {
        method: "POST",
        headers: { Origin: ORIGIN, "Content-Type": "application/x-www-form-urlencoded", "Content-Length": "999999" },
        body: "reason=x",
      }),
      env,
      storyDb().deps,
    );
    expect(r.status).toBe(413);
  });
});

describe("story page forms", () => {
  it("drafts get Approve and Reject forms that POST to this site", () => {
    const page = storyPage(STORY as Row, [], { databaseLabel: "test" });
    expect(page).toContain('<form method="post" action="/stories/42/approve">');
    expect(page).toContain('<form method="post" action="/stories/42/reject">');
    expect(page).toContain('name="reason" required maxlength="2000"');
  });

  it("other statuses get no forms", () => {
    const page = storyPage({ ...STORY, status: "published" }, [], { databaseLabel: "test" });
    expect(page).not.toContain("<form");
  });
});
