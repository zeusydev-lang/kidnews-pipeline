import { describe, expect, it, vi } from "vitest";
import { handle } from "../src/app";
import { html, raw, safeUrl } from "../src/html";
import { formatDay, formatTime, listPage, storyPage } from "../src/pages";
import { env, fakeDb, signedIn, STORY } from "./support";

const ctx = { databaseLabel: "test" };

describe("html", () => {
  it("escapes values but not nested html or raw()", () => {
    const inner = html`<b>${"<i>"}</b>`;
    expect(html`<p title="${'"x"'}">${"<script>"}${inner}${raw("<hr>")}</p>`.value).toBe(
      '<p title="&quot;x&quot;">&lt;script&gt;<b>&lt;i&gt;</b><hr></p>',
    );
  });

  it("renders lists and skips null, undefined and false", () => {
    expect(html`${["a", "<b>"]}${null}${undefined}${false}${0}`.value).toBe("a&lt;b&gt;0");
  });

  it("only lets http(s) URLs through", () => {
    expect(safeUrl("https://science.nasa.gov/x")).toBe("https://science.nasa.gov/x");
    expect(safeUrl("javascript:alert(1)")).toBe("#");
    expect(safeUrl("data:text/html,hi")).toBe("#");
    expect(safeUrl("not a url")).toBe("#");
    expect(safeUrl(null)).toBe("#");
  });
});

describe("formatting", () => {
  it("formats dates in UTC", () => {
    expect(formatDay(new Date("2026-11-05T23:30:00Z"))).toBe("Nov 05, 2026");
    expect(formatTime("2026-11-05T09:07:00Z")).toBe("Nov 05, 2026 09:07 UTC");
    expect(formatDay(null)).toBe("");
  });
});

describe("list page", () => {
  const rows = [
    { ...STORY, id: "3", status: "draft", kid_title: "Draft <one>" },
    { ...STORY, id: "2", status: "rejected", kid_title: "Bad one", review_notes: "Quiz Q3 off" },
    { ...STORY, id: "1", status: "published", kid_title: "Live one" },
  ];

  it("shows counts per status and only the chosen status", () => {
    const page = listPage(rows, "draft", ctx);
    expect(page).toContain("Draft (1)");
    expect(page).toContain("Rejected (1)");
    expect(page).toContain("All (3)");
    expect(page).toContain('href="/stories/3"');
    expect(page).not.toContain('href="/stories/1"');
    expect(page).toContain("Draft &lt;one&gt;");
  });

  it("shows the reject reason on rejected stories", () => {
    expect(listPage(rows, "rejected", ctx)).toContain("Reason: Quiz Q3 off");
  });

  it("says when there are none", () => {
    expect(listPage([], "approved", ctx)).toContain("No approved stories.");
  });

  it("shows a red banner only for production", () => {
    expect(listPage([], "draft", { databaseLabel: "production" })).toContain("PRODUCTION DATABASE");
    expect(listPage([], "draft", ctx)).not.toContain("PRODUCTION DATABASE");
    expect(listPage([], "draft", { databaseLabel: "" })).toContain("database: unknown");
  });
});

describe("story page", () => {
  const evals = [
    { check_name: "reading_level", passed: true, details: { grade: 7.1 }, judge_model: null },
    {
      check_name: "grounding",
      passed: false,
      details: { claims_checked: 9, unsupported: [{ claim: "It moved 5 km", evidence: "Not stated" }] },
      judge_model: "claude-haiku-5-5",
    },
  ];

  it("shows everything needed to review", () => {
    const page = storyPage(STORY, evals, ctx);
    for (const part of [
      "Glaciers on the move",
      "A glacier in Alaska is shrinking.",
      "<p>First paragraph.</p>",
      "<p>Second paragraph.</p>",
      "Big ideas",
      "A river of ice.",
      "Words to know",
      "Ice breaking off.",
      "Quiz (1 questions)",
      '<li class="right">Alaska ✓</li>',
      "Why: The story says Alaska.",
      "Checks (1/2 passed)",
      "Unsupported: “It moved 5 km”",
      "9 claims checked",
      "Image credit: NASA Earth Observatory",
      "Not reviewed or endorsed by NASA.",
      "Original article text (private, never published)",
      "Nov 20, 2026",
      'href="https://science.nasa.gov/earth/earth-observatory/columbia"',
    ]) {
      expect(page).toContain(part);
    }
  });

  it("escapes AI text everywhere", () => {
    const evil = "<script>alert(1)</script>";
    const story = {
      ...STORY,
      kid_title: evil,
      summary: evil,
      body: evil,
      questions: [{ ...STORY.questions[0], prompt: evil, options: [evil, "b", "c", "d"] }],
      glossary: [{ term: evil, definition: evil }],
      image_alt: '" onerror="alert(1)',
      source_url: "javascript:alert(1)",
    };
    const page = storyPage(story, [], ctx);
    expect(page).not.toContain("<script>");
    expect(page).not.toContain('" onerror="');
    expect(page).not.toContain("javascript:");
    expect(page).toContain("&lt;script&gt;");
  });

  it("warns about NASA attribution wording", () => {
    const page = storyPage({ ...STORY, summary: "According to NASA, ice melts." }, [], ctx);
    expect(page).toContain("Attribution warning.");
    expect(page).toContain("according to nasa");
  });

  it("shows status details instead of review for non-drafts", () => {
    const page = storyPage(
      { ...STORY, status: "rejected", review_notes: "Too scary" },
      [],
      ctx,
    );
    expect(page).toContain("Status: rejected");
    expect(page).toContain("Too scary");
    expect(page).not.toContain("Facts match the original article");
  });
});

describe("routes", () => {
  it("/ redirects to drafts", async () => {
    const r = await handle(signedIn("/"), env, fakeDb().deps);
    expect(r.status).toBe(303);
    expect(r.headers.get("Location")).toBe("/stories?status=draft");
  });

  it("/stories lists from the database", async () => {
    const db = fakeDb(() => [STORY]);
    const r = await handle(signedIn("/stories?status=draft"), env, db.deps);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("Glaciers on the move");
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].text).toMatch(/^select .* from stories order by id desc limit \$1$/s);
  });

  it("an unknown status falls back to drafts", async () => {
    const r = await handle(signedIn("/stories?status=<x>"), env, fakeDb().deps);
    expect(await r.text()).toContain('class="on">Draft');
  });

  it("/stories/:id shows the story and its checks", async () => {
    const db = fakeDb((text) => (text.includes("eval_runs") ? [] : [STORY]));
    const r = await handle(signedIn("/stories/42"), env, db.deps);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("Glaciers on the move");
    expect(db.calls.map((c) => c.params)).toEqual([[42], [42]]);
  });

  it("a missing story is a 404 page", async () => {
    const r = await handle(signedIn("/stories/999"), env, fakeDb().deps);
    expect(r.status).toBe(404);
    expect(await r.text()).toContain("No story 999.");
  });

  it("non-numeric ids and other paths are 404", async () => {
    for (const path of ["/stories/abc", "/stories/1/extra", "/admin"]) {
      expect((await handle(signedIn(path), env, fakeDb().deps)).status).toBe(404);
    }
  });

  it("every GET only reads", async () => {
    const db = fakeDb((text) => (text.includes("eval_runs") ? [] : [STORY]));
    for (const path of ["/", "/stories", "/stories?status=all", "/stories/42"]) {
      await handle(signedIn(path), env, db.deps);
    }
    for (const { text } of db.calls) expect(text.trim()).toMatch(/^select\b/i);
  });

  it("a database error is a 500 without details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fakeDb(() => {
      throw new Error("password authentication failed for kidnews_admin");
    });
    const r = await handle(signedIn("/stories"), env, db.deps);
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain("password");
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });

  it("msg and error from the query string are escaped", async () => {
    const r = await handle(signedIn("/stories?error=<b>x</b>"), env, fakeDb().deps);
    expect(await r.text()).toContain('<p class="flash err">&lt;b&gt;x&lt;/b&gt;</p>');
  });
});
