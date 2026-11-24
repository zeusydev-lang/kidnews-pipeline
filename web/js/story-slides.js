// Story page logic with no DOM: which slides a story has, which slide the
// URL points at, and the stories next to this one. Kept separate from
// story.js so it can be tested with Node (tests/web/story-slides.test.mjs).

import { paragraphs } from "./common.js";

export const RELATED_LIMIT = 3;

/**
 * The slides for one story, in order:
 *   1. the summary (with the image), 2. one slide per body paragraph,
 *   3. one per big idea, 4. words to know, 5. "Ready for the quiz?"
 * Each slide: { kind, label, heading, text: [paragraphs], words: [{term, definition}] }.
 */
export function buildSlides(story, { hasQuiz = false } = {}) {
  const slides = [];
  if (story.summary) {
    slides.push({ kind: "intro", label: "Story", heading: "In short", text: [story.summary], words: [] });
  }
  const body = paragraphs(story.body);
  body.forEach((text, i) => {
    slides.push({
      kind: "story",
      label: "Story",
      heading: body.length > 1 ? `The story, part ${i + 1} of ${body.length}` : "The story",
      text: [text],
      words: [],
    });
  });
  for (const concept of Array.isArray(story.concepts) ? story.concepts : []) {
    if (!concept?.name || !concept?.explanation) continue;
    slides.push({ kind: "idea", label: "Big idea", heading: concept.name, text: [concept.explanation], words: [] });
  }
  const words = (Array.isArray(story.glossary) ? story.glossary : [])
    .filter((w) => w?.term && w?.definition)
    .map((w) => ({ term: w.term, definition: w.definition }));
  if (words.length > 0) {
    slides.push({ kind: "words", label: "Words to know", heading: "Words to know", text: [], words });
  }
  if (hasQuiz) {
    slides.push({
      kind: "quiz",
      label: "Quiz",
      heading: "Ready for the quiz?",
      text: ["A few quick questions about what you just read. Pick an answer to see if you're right."],
      words: [],
    });
  }
  return slides;
}

/** "#slide-3" -> 2 (0-based). Anything else, or out of range, -> 0. */
export function slideFromHash(hash, count) {
  const match = /^#slide-(\d+)$/.exec(hash || "");
  if (!match) return 0;
  const index = Number.parseInt(match[1], 10) - 1;
  return index >= 0 && index < count ? index : 0;
}

/** The hash for a slide; the first slide has none. */
export function hashForSlide(index) {
  return index > 0 ? `#slide-${index + 1}` : "";
}

/** Keep an index inside 0..count-1. */
export function clampSlide(index, count) {
  return Math.min(Math.max(index, 0), Math.max(count - 1, 0));
}

/**
 * Stories around this one in index.json (newest first):
 * newer, older, and up to RELATED_LIMIT others with the same topic.
 */
export function neighbours(stories, slug, topic) {
  const list = Array.isArray(stories) ? stories : [];
  const at = list.findIndex((s) => s.slug === slug);
  const related = topic
    ? list.filter((s) => s.slug !== slug && s.topic === topic).slice(0, RELATED_LIMIT)
    : [];
  return {
    newer: at > 0 ? list[at - 1] : null,
    older: at >= 0 && at < list.length - 1 ? list[at + 1] : null,
    related,
  };
}
