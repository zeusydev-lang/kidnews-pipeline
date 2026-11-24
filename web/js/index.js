// Home page: today's story large, then earlier stories filtered by topic
// and month, grouped by month, 6 at a time. The filters live in the URL
// (?topic=weather&month=2026-11&show=12) so Back and shared links work.
// The logic is in home.js; this file only builds the page.

import { el, fetchJson, isValidSlug, safeUrl } from "./common.js";
import {
  PAGE_SIZE,
  dateParts,
  filterStories,
  groupByMonth,
  monthOptions,
  readState,
  writeState,
} from "./home.js";

const $ = (id) => document.getElementById(id);

let earlier = []; // every story except today's, newest first
let topics = []; // topics that have at least one earlier story, in list order
let state = { topic: null, month: null, shown: PAGE_SIZE };

const storyHref = (story) => `story.html?slug=${encodeURIComponent(story.slug)}`;
const timeEl = (parts, text) => parts && el("time", { datetime: parts.iso, text });

function todayCard(story) {
  const image = safeUrl(story.image_url);
  const parts = dateParts(story.published_at);
  return el(
    "article",
    { class: "today-card" },
    image &&
      el("figure", { class: "media" },
        el("img", { src: image, alt: "", referrerpolicy: "no-referrer" }),
        story.image_credit && el("figcaption", { text: `Image: ${story.image_credit}` })),
    el(
      "div",
      { class: "content" },
      el("p", { class: "meta" },
        story.topic && el("span", { class: "tag", text: story.topic }),
        timeEl(parts, parts?.long)),
      el("h3", {}, el("a", { href: storyHref(story), text: story.kid_title })),
      story.summary && el("p", { class: "summary", text: story.summary }),
      el("a", { class: "button", href: storyHref(story), text: "Read the story" }),
    ),
  );
}

function rowCard(story) {
  const parts = dateParts(story.published_at);
  return el(
    "li",
    { class: "row-card" },
    el(
      "a",
      { class: "row-link", href: storyHref(story) },
      parts &&
        el("span", { class: "datebox", "aria-hidden": "true" },
          el("span", { class: "weekday", text: parts.weekdayShort }),
          el("span", { class: "day", text: String(parts.day) })),
      el("span", { class: "row-text" },
        el("span", { class: "row-meta" },
          story.topic && `${story.topic} · `,
          timeEl(parts, parts?.short)),
        el("span", { class: "row-title", text: story.kid_title })),
    ),
  );
}

function renderTopics() {
  const choices = [{ label: "All", value: null }, ...topics.map((t) => ({ label: t, value: t }))];
  $("topics").replaceChildren(
    ...choices.map(({ label, value }) =>
      el("button", {
        type: "button",
        class: "chip",
        "aria-pressed": state.topic === value ? "true" : "false",
        text: label,
        onclick: () => setState({ topic: value, shown: PAGE_SIZE }),
      })),
  );
}

function renderMonths(months) {
  const select = $("month");
  const option = (m) => el("option", { value: m.key, text: `${m.label} (${m.count})` });
  const years = [...new Set(months.map((m) => m.year))];
  select.replaceChildren(
    el("option", { value: "", text: "All months" }),
    ...(years.length > 1
      ? years.map((y) => el("optgroup", { label: String(y) }, ...months.filter((m) => m.year === y).map(option)))
      : months.map(option)),
  );
  select.addEventListener("change", () => setState({ month: select.value || null, shown: PAGE_SIZE }));
}

function setState(changes, { focusFrom = null } = {}) {
  state = { ...state, ...changes };
  history.replaceState(null, "", location.pathname + writeState(state));
  render(focusFrom);
}

function render(focusFrom = null) {
  for (const button of $("topics").children) {
    const value = button.textContent === "All" ? null : button.textContent;
    button.setAttribute("aria-pressed", state.topic === value ? "true" : "false");
  }
  $("month").value = state.month || "";
  $("clear").hidden = !state.topic && !state.month;

  const matching = filterStories(earlier, state);
  const shown = matching.slice(0, state.shown);
  const counts = new Map();
  for (const story of matching) {
    const key = dateParts(story.published_at)?.monthKey;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  $("groups").replaceChildren(
    ...groupByMonth(shown).map((group) => {
      const total = counts.get(group.key) || group.stories.length;
      return el(
        "div",
        { class: "month-group" },
        el("h3", { class: "month-heading" },
          el("span", { text: group.label }),
          el("span", { class: "month-count", text: `${total} ${total === 1 ? "story" : "stories"}` })),
        el("ul", { class: "rows" }, ...group.stories.map(rowCard)),
      );
    }),
  );

  $("count").textContent = matching.length ? `Showing ${shown.length} of ${matching.length}` : "";
  $("empty").hidden = matching.length > 0;
  $("more").hidden = shown.length >= matching.length;

  // After "Show more", move keyboard focus to the first new story.
  if (focusFrom !== null) $("groups").querySelectorAll(".row-link")[focusFrom]?.focus();
}

async function main() {
  const status = $("status");
  try {
    const data = await fetchJson("data/index.json");
    const stories = (data.stories || []).filter((s) => isValidSlug(s.slug) && s.kid_title);
    if (stories.length === 0) {
      status.textContent = "No stories yet. Check back soon!";
      return;
    }
    status.remove();

    $("today-card").replaceChildren(todayCard(stories[0]));
    $("today").hidden = false;

    earlier = stories.slice(1);
    if (earlier.length === 0) return;

    const listed = Array.isArray(data.topics) ? data.topics : [];
    const used = new Set(earlier.map((s) => s.topic).filter(Boolean));
    topics = [...listed.filter((t) => used.has(t)), ...[...used].filter((t) => !listed.includes(t))];
    const months = monthOptions(earlier);

    state = readState(location.search, topics, months.map((m) => m.key));
    renderTopics();
    renderMonths(months);
    $("clear").addEventListener("click", () => setState({ topic: null, month: null, shown: PAGE_SIZE }));
    $("more").addEventListener("click", () => {
      const from = state.shown;
      setState({ shown: state.shown + PAGE_SIZE }, { focusFrom: from });
    });
    $("earlier").hidden = false;
    render();
  } catch (err) {
    console.error(err);
    status.textContent = "Sorry, the stories couldn't be loaded. Please try again later.";
  }
}

main();
