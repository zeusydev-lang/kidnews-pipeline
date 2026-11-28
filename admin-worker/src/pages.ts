/** The admin pages, ported from admin/templates/*.html. Plain HTML, no
 * scripts. Every value goes through html`...`, which escapes it. */

import { storyAttributionWarnings } from "./checks";
import { REASON_MAX, STATUSES, type Row } from "./db";
import { html, raw, safeUrl, type SafeHtml } from "./html";

const CSS = raw(`
:root { --accent:#1d6b75; --bg:#f6f6f3; --surface:#fff; --border:#ddd9cf; --muted:#5d6970;
        --good:#1f7a3d; --good-soft:#e3f4e8; --bad:#a3361f; --bad-soft:#fbe7e2; --warn-soft:#fff4d6; }
* { box-sizing: border-box; }
body { margin:0; font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; background:var(--bg); color:#1f2a2e; }
a { color: var(--accent); }
.wrap { max-width: 64rem; margin: 0 auto; padding: 0 1rem; }
header.top { background: var(--accent); color:#fff; }
header.top .wrap { display:flex; align-items:center; gap:1rem; padding:.7rem 1rem; }
header.top a { color:#fff; text-decoration:none; font-weight:700; }
.branch { margin-left:auto; font-size:.85rem; background:rgb(255 255 255 / .2); padding:.15rem .6rem; border-radius:999px; }
.prod-banner { background:#b3261e; color:#fff; text-align:center; font-weight:800; padding:.5rem; letter-spacing:.04em; }
main { padding: 1.25rem 0 3rem; }
h1 { font-size:1.6rem; margin:.25rem 0 .75rem; line-height:1.25; overflow-wrap:anywhere; }
h2 { font-size:1.2rem; margin:1.75rem 0 .5rem; }
.flash { padding:.6rem .9rem; border-radius:8px; margin-bottom:1rem; }
.flash.ok { background:var(--good-soft); color:var(--good); }
.flash.err { background:var(--bad-soft); color:var(--bad); }
.tabs { display:flex; flex-wrap:wrap; gap:.4rem; margin-bottom:1rem; }
.tabs a { padding:.3rem .8rem; border-radius:999px; border:1px solid var(--border); background:var(--surface); text-decoration:none; color:inherit; }
.tabs a.on { background:var(--accent); color:#fff; border-color:var(--accent); }
ul.rows { list-style:none; margin:0; padding:0; background:var(--surface); border:1px solid var(--border); border-radius:10px; }
ul.rows > li { padding:.7rem .9rem; border-bottom:1px solid var(--border); }
ul.rows > li:last-child { border-bottom:0; }
ul.rows a.title { font-weight:600; display:block; overflow-wrap:anywhere; }
.pill { display:inline-block; font-size:.8rem; padding:.05rem .55rem; border-radius:999px; background:#eee; }
.pill.draft { background:#e8eef8; } .pill.approved { background:var(--good-soft); color:var(--good); }
.pill.rejected { background:var(--bad-soft); color:var(--bad); } .pill.published { background:#e0f0ef; color:var(--accent); }
.muted { color:var(--muted); font-size:.9rem; }
.card { background:var(--surface); border:1px solid var(--border); border-radius:10px; padding:1rem 1.2rem; margin:.75rem 0; overflow-wrap:anywhere; }
.grid { display:grid; gap:1rem; grid-template-columns: minmax(0, 1fr); }
@media (min-width: 900px) { .grid { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); } .sticky { position:sticky; top:1rem; } }
.warn { background:var(--warn-soft); border-color:#e6c766; }
.quiz ol { padding-left:1.2rem; } .quiz li.right { color:var(--good); font-weight:700; }
dl dt { font-weight:700; margin-top:.5rem; } dl dd { margin:0; }
details pre { white-space:pre-wrap; font:inherit; font-size:.92rem; background:#fafaf7; padding:.75rem; border-radius:8px; max-height:28rem; overflow:auto; }
img.lead { max-width:100%; height:auto; border-radius:8px; }
button, .btn { font:inherit; font-weight:600; border:0; border-radius:8px; padding:.7rem 1rem; cursor:pointer; }
.btn-approve { background:var(--good); color:#fff; width:100%; }
.btn-reject { background:var(--bad); color:#fff; width:100%; }
textarea { width:100%; font:inherit; padding:.5rem; border:1px solid var(--border); border-radius:8px; min-height:5rem; }
label { font-weight:600; display:block; margin:.6rem 0 .3rem; }
ul.checklist { padding-left:1.1rem; margin:.25rem 0; }
ul.checks { list-style:none; padding:0; margin:.25rem 0; }
ul.checks > li { padding:.35rem 0; border-bottom:1px solid var(--border); }
ul.checks > li:last-child { border-bottom:0; }
ul.checks ul { margin:.35rem 0 0; padding-left:1.2rem; font-size:.95rem; }
`);

export interface PageContext {
  databaseLabel: string; // "production", "test", ... or "" when not set
  actionsUrl?: string; // set when "Publish now" is configured: the workflow's runs on GitHub
  msg?: string;
  error?: string;
}

export function layout(title: string, content: SafeHtml, ctx: PageContext): string {
  const label = ctx.databaseLabel || "unknown";
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<title>${title} · KidNews admin</title>
<style>${CSS}</style>
</head>
<body>
${label === "production" ? html`<div class="prod-banner">PRODUCTION DATABASE: changes here go to the live site</div>` : ""}
<header class="top"><div class="wrap">
  <a href="/stories?status=draft">KidNews admin</a>
  <span class="branch">database: ${label}</span>
</div></header>
<main class="wrap">
${ctx.msg ? html`<p class="flash ok">${ctx.msg}</p>` : ""}
${ctx.error ? html`<p class="flash err">${ctx.error}</p>` : ""}
${content}
</main>
</body>
</html>`.value;
}

// --- Formatting --------------------------------------------------------------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Nov 27, 2026" in UTC. */
export function formatDay(value: unknown): string {
  const d = toDate(value);
  if (!d) return "";
  return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, "0")}, ${d.getUTCFullYear()}`;
}

/** "Nov 27, 2026 14:05 UTC". */
export function formatTime(value: unknown): string {
  const d = toDate(value);
  if (!d) return "";
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${formatDay(d)} ${hh}:${mm} UTC`;
}

const has = (v: unknown) => v !== null && v !== undefined && v !== "";

// --- List page ---------------------------------------------------------------

export function listPage(all: Row[], status: string, ctx: PageContext): string {
  const counts = new Map<string, number>();
  for (const s of all) counts.set(s.status, (counts.get(s.status) ?? 0) + 1);
  const rows = status === "all" ? all : all.filter((s) => s.status === status);

  const tabs = [
    ...STATUSES.map(
      (s) =>
        html`<a href="/stories?status=${s}" class="${s === status ? "on" : ""}">${s[0].toUpperCase() + s.slice(1)} (${counts.get(s) ?? 0})</a>`,
    ),
    html`<a href="/stories?status=all" class="${status === "all" ? "on" : ""}">All (${all.length})</a>`,
  ];

  const list = rows.length
    ? html`<ul class="rows">${rows.map(
        (s) => html`<li>
  <a class="title" href="/stories/${s.id}">${s.kid_title || s.title}</a>
  <div class="muted">${s.title}</div>
  <div class="muted"><span class="pill ${s.status}">${s.status}</span>
    · #${s.id}${s.topic ? html` · ${s.topic}` : ""}${has(s.reading_level) ? html` · grade ${s.reading_level}` : ""}
    · ${formatDay(s.fetched_on)}</div>
  ${s.status === "rejected" && s.review_notes ? html`<div class="muted">Reason: ${s.review_notes}</div>` : ""}
</li>`,
      )}</ul>`
    : html`<p class="card muted">No ${status === "all" ? "" : status} stories.</p>`;

  return layout(
    "Stories",
    html`<h1>Stories</h1>${publishCard(counts.get("approved") ?? 0, ctx)}<nav class="tabs">${tabs}</nav>${list}`,
    ctx,
  );
}

/** "Publish now", shown when approved stories are waiting. Without it they go
 * live on the next daily run (12:17 UTC). */
function publishCard(waiting: number, ctx: PageContext): SafeHtml | "" {
  if (!waiting) return "";
  const stories = waiting === 1 ? "1 approved story is" : `${waiting} approved stories are`;
  if (!ctx.actionsUrl) {
    return html`<p class="card muted">${stories} waiting. They go live on the next daily run (12:17 UTC).</p>`;
  }
  return html`<div class="card">
  <p style="margin-top:0">${stories} waiting to go live. They publish on the next daily run (12:17 UTC), or now:</p>
  <form method="post" action="/publish"><button class="btn-approve" type="submit">Publish now</button></form>
  <p class="muted" style="margin-bottom:0">Starts the publish job on GitHub. The site updates in a few minutes. <a href="${safeUrl(ctx.actionsUrl)}" target="_blank" rel="noopener noreferrer">See runs</a></p>
</div>`;
}

// --- Story page --------------------------------------------------------------

function checksCard(evals: Row[]): SafeHtml {
  if (!evals.length) {
    return html`<div class="card"><p class="muted" style="margin:0">No check results stored for this story (it was made before evals were added).</p></div>`;
  }
  const flagged = evals.filter((e) => !e.passed).length;
  const items = evals.map((e) => {
    const d = e.details ?? {};
    const problems = e.passed
      ? ""
      : html`<ul>
  ${(d.unsupported ?? []).map((c: Row) => html`<li>Unsupported: “${c.claim}”<br><span class="muted">${c.evidence}</span></li>`)}
  ${(d.problems ?? []).map((p: Row) => html`<li>Quiz Q${p.question_number}: ${p.note}</li>`)}
  ${d.phrases?.length ? html`<li>Wording: ${d.phrases.join(", ")}</li>` : ""}
  ${d.unused?.length ? html`<li>Not in story: ${d.unused.join(", ")}</li>` : ""}
  ${d.notes ? html`<li>${d.notes}</li>` : ""}
  ${d.error ? html`<li>Judge didn't run: ${d.error}</li>` : ""}
</ul>`;
    return html`<li>
  <span class="pill ${e.passed ? "approved" : "rejected"}">${e.passed ? "pass" : "flag"}</span>
  <strong>${e.check_name}</strong>
  ${e.check_name === "reading_level" ? html`<span class="muted">grade ${d.grade}</span>` : ""}
  ${e.check_name === "grounding" ? html`<span class="muted">${d.claims_checked} claims checked</span>` : ""}
  ${e.judge_model ? html`<span class="muted">· ${e.judge_model}</span>` : ""}
  ${problems}
</li>`;
  });
  return html`<div class="card ${flagged ? "warn" : ""}">
  <h2 style="margin-top:0">Checks (${evals.length - flagged}/${evals.length} passed)</h2>
  <ul class="checks">${items}</ul>
  <p class="muted">Flags are for you to weigh. Only an unsafe verdict stops a story from being saved.</p>
</div>`;
}

function reviewCard(story: Row): SafeHtml {
  if (story.status !== "draft") {
    return html`<div class="card sticky">
  <h2 style="margin-top:0">Status: ${story.status}</h2>
  ${story.approved_at ? html`<p class="muted">Approved ${formatTime(story.approved_at)}</p>` : ""}
  ${story.published_at ? html`<p class="muted">Published ${formatTime(story.published_at)}</p>` : ""}
  ${story.review_notes ? html`<p><strong>Reason:</strong> ${story.review_notes}</p>` : ""}
  <p class="muted">Only drafts can be approved or rejected.</p>
</div>`;
  }
  return html`<div class="card sticky">
  <h2 style="margin-top:0">Review</h2>
  <ul class="checklist muted">
    <li>Facts match the original article</li>
    <li>Reads at grade 6–8</li>
    <li>Every quiz answer is in the story</li>
    <li>Calm, kid-friendly tone, no scary wording</li>
    <li>No “according to NASA” style wording</li>
    <li>Image credit is NASA, not a third party</li>
  </ul>
  ${reviewActions(story)}
</div>`;
}

/** Approve / Reject forms. Plain POST forms; reject asks again on its own page. */
function reviewActions(story: Row): SafeHtml {
  return html`<form method="post" action="/stories/${story.id}/approve">
    <button class="btn-approve" type="submit">Approve</button>
  </form>
  <form method="post" action="/stories/${story.id}/reject">
    <label for="reason">Reason for rejecting</label>
    <textarea id="reason" name="reason" required maxlength="${REASON_MAX}" placeholder="e.g. Quiz question 3 isn't answered in the story"></textarea>
    <button class="btn-reject" type="submit">Reject…</button>
  </form>`;
}

/** Second step of Reject: nothing has changed yet. */
export function confirmRejectPage(story: Row, reason: string, ctx: PageContext): string {
  const content = html`
<p><a href="/stories/${story.id}">← Back to the story</a></p>
<h1>Reject “${story.kid_title || story.title}”?</h1>
<div class="card">
  <p><strong>Reason:</strong></p>
  <p style="white-space:pre-wrap">${reason}</p>
  <p class="muted">The story won't be published. This can't be undone from the admin page.</p>
  <form method="post" action="/stories/${story.id}/reject">
    <input type="hidden" name="reason" value="${reason}">
    <input type="hidden" name="confirm" value="yes">
    <button class="btn-reject" type="submit">Yes, reject story ${story.id}</button>
  </form>
  <p><a href="/stories/${story.id}">Cancel</a></p>
</div>`;
  return layout("Confirm reject", content, ctx);
}

export function storyPage(story: Row, evals: Row[], ctx: PageContext): string {
  const warnings = storyAttributionWarnings(story);
  const paragraphs = String(story.body ?? "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const questions: Row[] = story.questions ?? [];

  const content = html`
<p><a href="/stories?status=${story.status}">← Back to ${story.status} stories</a></p>
<h1>${story.kid_title || "(no kid title)"}</h1>
<p class="muted">
  <span class="pill ${story.status}">${story.status}</span>
  · Story ${story.id} · ${story.topic || "no topic"}
  · Reading level ${has(story.reading_level) ? story.reading_level : "?"} (target 6–8)
  · ${story.model} / prompt ${story.prompt_version}
</p>
<div class="grid">
<div>
  ${warnings.length ? html`<div class="card warn"><strong>Attribution warning.</strong> The text uses wording that credits NASA for AI-written content: ${warnings.join(", ")}. Reject this story.</div>` : ""}
  ${checksCard(evals)}
  <div class="card">
    ${story.image_url ? html`<p><img class="lead" src="${safeUrl(story.image_url)}" alt="${story.image_alt ?? ""}"></p><p class="muted">Image description: ${story.image_alt || "none"}</p>` : ""}
    <h2 style="margin-top:0">Summary</h2>
    <p>${story.summary ?? ""}</p>
    <h2>Story</h2>
    ${paragraphs.map((p) => html`<p>${p}</p>`)}
  </div>
  ${story.concepts?.length ? html`<div class="card"><h2 style="margin-top:0">Big ideas</h2><dl>${story.concepts.map((c: Row) => html`<dt>${c.name}</dt><dd>${c.explanation}</dd>`)}</dl></div>` : ""}
  ${story.glossary?.length ? html`<div class="card"><h2 style="margin-top:0">Words to know</h2><dl>${story.glossary.map((g: Row) => html`<dt>${g.term}</dt><dd>${g.definition}</dd>`)}</dl></div>` : ""}
  <div class="card quiz">
    <h2 style="margin-top:0">Quiz (${questions.length} questions)</h2>
    ${questions.length
      ? questions.map(
          (q, i) => html`<p><strong>${i + 1}. ${q.prompt}</strong></p>
<ol type="A">${(q.options ?? []).map((o: string, j: number) =>
            j === q.correct_index ? html`<li class="right">${o} ✓</li>` : html`<li>${o}</li>`,
          )}</ol>
<p class="muted">Why: ${q.explanation}</p>`,
        )
      : html`<p class="muted">No quiz.</p>`}
  </div>
  <div class="card">
    <h2 style="margin-top:0">Source</h2>
    <p><a href="${safeUrl(story.source_url)}" target="_blank" rel="noopener noreferrer">${story.title}</a>, ${story.publisher_name}
      ${story.published_on ? html`· ${formatDay(story.published_on)}` : ""}
      ${story.author ? html`· ${story.author}` : ""}</p>
    <p class="muted">Image credit: ${story.image_credit || "none"}${story.image_url ? html` · <a href="${safeUrl(story.image_url)}" target="_blank" rel="noopener noreferrer">image</a>` : ""}</p>
    <p class="muted">Credit line on the site: “Based on ${story.title}, ${story.publisher_name}. Summary and quiz written by AI and checked by a person. Not reviewed or endorsed by NASA.”</p>
    ${story.source_text ? html`<details><summary>Original article text (private, never published)</summary><pre>${story.source_text}</pre></details>` : ""}
  </div>
</div>
<aside>${reviewCard(story)}</aside>
</div>`;

  return layout(story.kid_title || story.title || `Story ${story.id}`, content, ctx);
}

export function notFoundPage(message: string, ctx: PageContext): string {
  return layout(
    "Not found",
    html`<h1>Not found</h1><p class="card">${message}</p><p><a href="/stories?status=draft">← Back to drafts</a></p>`,
    ctx,
  );
}
