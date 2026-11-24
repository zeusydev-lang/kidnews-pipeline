// Tests for web/js/story-slides.js. Run with: node --test "tests/web/*.test.mjs"

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  RELATED_LIMIT,
  buildSlides,
  clampSlide,
  hashForSlide,
  neighbours,
  slideFromHash,
} from "../../web/js/story-slides.js";

const STORY = {
  summary: "A desert bloomed.",
  body: "First paragraph.\n\nSecond paragraph.\n\n\nThird paragraph.",
  concepts: [
    { name: "El Niño", explanation: "Warmer Pacific water." },
    { name: "", explanation: "Ignored: no name." },
    { name: "Seeds", explanation: "They can wait for years." },
  ],
  glossary: [
    { term: "Desert", definition: "A dry place." },
    { term: "Bloom", definition: "" },
  ],
};

test("buildSlides: summary, each paragraph, big ideas, words, quiz", () => {
  const slides = buildSlides(STORY, { hasQuiz: true });
  assert.deepEqual(slides.map((s) => s.kind), ["intro", "story", "story", "story", "idea", "idea", "words", "quiz"]);
  assert.deepEqual(slides.map((s) => s.heading), [
    "In short",
    "The story, part 1 of 3",
    "The story, part 2 of 3",
    "The story, part 3 of 3",
    "El Niño",
    "Seeds",
    "Words to know",
    "Ready for the quiz?",
  ]);
  assert.deepEqual(slides[2].text, ["Second paragraph."]);
  assert.deepEqual(slides[6].words, [{ term: "Desert", definition: "A dry place." }]);
});

test("buildSlides leaves out empty parts and the quiz slide when there's no quiz", () => {
  const slides = buildSlides({ summary: "S", body: "Only one." });
  assert.deepEqual(slides.map((s) => [s.kind, s.heading]), [["intro", "In short"], ["story", "The story"]]);
});

test("buildSlides copes with missing or malformed fields", () => {
  assert.deepEqual(buildSlides({}), []);
  assert.equal(buildSlides({ summary: "S", concepts: "oops", glossary: null }).length, 1);
});

test("slideFromHash reads #slide-N and ignores anything else", () => {
  assert.equal(slideFromHash("#slide-3", 8), 2);
  assert.equal(slideFromHash("#slide-1", 8), 0);
  assert.equal(slideFromHash("#slide-9", 8), 0, "out of range");
  assert.equal(slideFromHash("#slide-0", 8), 0);
  assert.equal(slideFromHash("#quiz-heading", 8), 0);
  assert.equal(slideFromHash("", 8), 0);
});

test("hashForSlide round-trips with slideFromHash", () => {
  assert.equal(hashForSlide(0), "");
  for (const i of [1, 4, 7]) assert.equal(slideFromHash(hashForSlide(i), 8), i);
});

test("clampSlide keeps the index in range", () => {
  assert.equal(clampSlide(-1, 5), 0);
  assert.equal(clampSlide(9, 5), 4);
  assert.equal(clampSlide(2, 5), 2);
  assert.equal(clampSlide(0, 0), 0);
});

const LIST = [
  { slug: "a", topic: "Weather" },
  { slug: "b", topic: "Water" },
  { slug: "c", topic: "Weather" },
  { slug: "d", topic: "Weather" },
  { slug: "e", topic: "Weather" },
  { slug: "f", topic: "Weather" },
];

test("neighbours: newer, older and same-topic stories", () => {
  const n = neighbours(LIST, "c", "Weather");
  assert.equal(n.newer.slug, "b");
  assert.equal(n.older.slug, "d");
  assert.deepEqual(n.related.map((s) => s.slug), ["a", "d", "e"]);
  assert.equal(n.related.length, RELATED_LIMIT);
});

test("neighbours at the ends of the list, and for an unknown story", () => {
  assert.equal(neighbours(LIST, "a", "Weather").newer, null);
  assert.equal(neighbours(LIST, "f", "Weather").older, null);
  const unknown = neighbours(LIST, "zzz", "Water");
  assert.equal(unknown.newer, null);
  assert.equal(unknown.older, null);
  assert.deepEqual(unknown.related.map((s) => s.slug), ["b"]);
  assert.deepEqual(neighbours(null, "a", null), { newer: null, older: null, related: [] });
});
