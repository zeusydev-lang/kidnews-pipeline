/** Wording that credits AI-written text to NASA. Keep in step with
 * ATTRIBUTION_PATTERNS in core/checks.py (test/checks.test.ts compares them). */

export const ATTRIBUTION_PATTERNS = [
  "according to nasa",
  "nasa says",
  "nasa said",
  "nasa reports",
  "nasa reported",
  "nasa scientists say",
  "nasa explains",
  "nasa confirms",
  "nasa wrote",
  "written by nasa",
  "(reviewed|approved|endorsed|verified) by nasa",
];

const REGEXES = ATTRIBUTION_PATTERNS.map((p) => new RegExp(String.raw`\b${p}\b`, "i"));

export function attributionProblems(...texts: (string | null | undefined)[]): string[] {
  const combined = texts.filter(Boolean).join(" ");
  return ATTRIBUTION_PATTERNS.filter((_, i) => REGEXES[i].test(combined));
}

/** Same fields as attribution_warnings in admin/app.py. */
export function storyAttributionWarnings(story: Record<string, any>): string[] {
  const fields: (string | undefined)[] = [story.kid_title, story.summary, story.body];
  for (const q of story.questions ?? []) {
    fields.push(q.prompt, q.explanation, ...(q.options ?? []));
  }
  return attributionProblems(...fields);
}
