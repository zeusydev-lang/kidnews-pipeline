// Tests for web/js/home.js (the home page logic). Run with: node --test "tests/web/*.test.mjs"

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PAGE_SIZE,
  dateParts,
  filterStories,
  groupByMonth,
  monthOptions,
  readState,
  topicSlug,
  writeState,
} from "../../web/js/home.js";

const story = (slug, topic, published_at) => ({ slug, topic, published_at, kid_title: slug });

const STORIES = [
  story("storm", "Weather", "2026-11-20T12:20:00Z"),
  story("bloom", "Land and plants", "2026-11-19T12:20:00Z"),
  story("lightning", "Weather", "2026-11-17T12:20:00Z"),
  story("fog", "Weather", "2026-10-30T12:20:00Z"),
  story("mangroves", "Oceans and coasts", "2026-10-14T12:20:00Z"),
  story("glacier", "Ice and snow", "2025-12-02T12:20:00Z"),
];
const TOPICS = ["Weather", "Water", "Oceans and coasts", "Ice and snow", "Land and plants"];

test("topicSlug makes URL-safe names", () => {
  assert.equal(topicSlug("Oceans and coasts"), "oceans-and-coasts");
  assert.equal(topicSlug("Weather"), "weather");
});

test("dateParts uses UTC, so late-evening stories keep their date", () => {
  const parts = dateParts("2026-11-19T23:30:00Z");
  assert.equal(parts.iso, "2026-11-19");
  assert.equal(parts.monthKey, "2026-11");
  assert.equal(parts.monthLabel, "November 2026");
  assert.equal(parts.weekdayShort, "Thu");
  assert.equal(parts.day, 19);
  assert.equal(parts.short, "Nov 19, 2026");
  assert.equal(parts.long, "Thursday, November 19, 2026");
});

test("dateParts returns null for missing or bad dates", () => {
  assert.equal(dateParts(null), null);
  assert.equal(dateParts("not a date"), null);
});

test("monthOptions lists months newest first with counts", () => {
  assert.deepEqual(monthOptions(STORIES), [
    { key: "2026-11", label: "November 2026", year: 2026, count: 3 },
    { key: "2026-10", label: "October 2026", year: 2026, count: 2 },
    { key: "2025-12", label: "December 2025", year: 2025, count: 1 },
  ]);
});

test("filterStories combines topic and month", () => {
  const slugs = (list) => list.map((s) => s.slug);
  assert.equal(filterStories(STORIES).length, STORIES.length);
  assert.deepEqual(slugs(filterStories(STORIES, { topic: "Weather" })), ["storm", "lightning", "fog"]);
  assert.deepEqual(slugs(filterStories(STORIES, { month: "2026-10" })), ["fog", "mangroves"]);
  assert.deepEqual(slugs(filterStories(STORIES, { topic: "Weather", month: "2026-10" })), ["fog"]);
  assert.deepEqual(filterStories(STORIES, { topic: "Water" }), []);
});

test("groupByMonth keeps order and splits at each new month", () => {
  const groups = groupByMonth(STORIES);
  assert.deepEqual(groups.map((g) => [g.label, g.stories.length]), [
    ["November 2026", 3],
    ["October 2026", 2],
    ["December 2025", 1],
  ]);
});

test("readState understands a full URL", () => {
  const state = readState("?topic=oceans-and-coasts&month=2026-10&show=12", TOPICS, ["2026-11", "2026-10"]);
  assert.deepEqual(state, { topic: "Oceans and coasts", month: "2026-10", shown: 12 });
});

test("readState ignores unknown or broken values", () => {
  assert.deepEqual(readState("?topic=volcanoes&month=1999-01&show=lots", TOPICS, ["2026-11"]), {
    topic: null, month: null, shown: PAGE_SIZE,
  });
  assert.equal(readState("?show=-5", TOPICS, []).shown, PAGE_SIZE);
  assert.equal(readState("?show=8", TOPICS, []).shown, 12, "rounds up to whole pages");
});

test("writeState leaves out defaults and round-trips", () => {
  assert.equal(writeState({ topic: null, month: null, shown: PAGE_SIZE }), "");
  const query = writeState({ topic: "Ice and snow", month: "2026-11", shown: 18 });
  assert.equal(query, "?topic=ice-and-snow&month=2026-11&show=18");
  assert.deepEqual(readState(query, TOPICS, ["2026-11"]), { topic: "Ice and snow", month: "2026-11", shown: 18 });
});
