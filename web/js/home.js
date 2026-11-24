// Home page logic with no DOM: filtering, month grouping, dates and the
// URL state. Kept separate from index.js so it can be tested with Node
// (tests/web/home.test.mjs).

export const PAGE_SIZE = 6;

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const SHORT_MONTHS = MONTHS.map((m) => m.slice(0, 3));
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Oceans and coasts" -> "oceans-and-coasts" (for the URL). */
export function topicSlug(topic) {
  return String(topic).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** Date parts in UTC, matching formatDate in common.js. Null if the date is bad. */
export function dateParts(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const weekday = WEEKDAYS[date.getUTCDay()];
  return {
    iso: date.toISOString().slice(0, 10),
    monthKey: `${year}-${String(month + 1).padStart(2, "0")}`,
    monthLabel: `${MONTHS[month]} ${year}`,
    year,
    day,
    weekdayShort: weekday.slice(0, 3),
    short: `${SHORT_MONTHS[month]} ${day}, ${year}`,
    long: `${weekday}, ${MONTHS[month]} ${day}, ${year}`,
  };
}

/** Months that have stories, newest first: [{ key, label, year, count }]. */
export function monthOptions(stories) {
  const byKey = new Map();
  for (const story of stories) {
    const parts = dateParts(story.published_at);
    if (!parts) continue;
    const entry = byKey.get(parts.monthKey)
      || { key: parts.monthKey, label: parts.monthLabel, year: parts.year, count: 0 };
    entry.count += 1;
    byKey.set(parts.monthKey, entry);
  }
  return [...byKey.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
}

/** Stories matching the topic and month (null means any). */
export function filterStories(stories, { topic = null, month = null } = {}) {
  return stories.filter((story) => {
    if (topic && story.topic !== topic) return false;
    if (month && dateParts(story.published_at)?.monthKey !== month) return false;
    return true;
  });
}

/** Consecutive stories grouped by month, keeping their order: [{ key, label, stories }]. */
export function groupByMonth(stories) {
  const groups = [];
  for (const story of stories) {
    const parts = dateParts(story.published_at);
    const key = parts ? parts.monthKey : "unknown";
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      group = { key, label: parts ? parts.monthLabel : "Earlier", stories: [] };
      groups.push(group);
    }
    group.stories.push(story);
  }
  return groups;
}

/**
 * Read the filters from the URL. Unknown topics or months are ignored, so a
 * hand-edited or old link still shows stories.
 */
export function readState(search, topics, monthKeys) {
  const params = new URLSearchParams(search);
  const topic = topics.find((t) => topicSlug(t) === params.get("topic")) || null;
  const month = monthKeys.includes(params.get("month")) ? params.get("month") : null;
  const asked = Number.parseInt(params.get("show"), 10);
  const shown = Number.isFinite(asked) && asked > PAGE_SIZE
    ? Math.ceil(asked / PAGE_SIZE) * PAGE_SIZE
    : PAGE_SIZE;
  return { topic, month, shown };
}

/** The URL query for a state, leaving out defaults ("" when nothing is set). */
export function writeState({ topic, month, shown }) {
  const params = new URLSearchParams();
  if (topic) params.set("topic", topicSlug(topic));
  if (month) params.set("month", month);
  if (shown > PAGE_SIZE) params.set("show", String(shown));
  const query = params.toString();
  return query ? `?${query}` : "";
}
