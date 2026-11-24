// Story page: story.html?slug=<slug>
// The story as slides (summary, body, big ideas, words to know), then the
// quiz, the source credit and links to other stories. Which slides exist and
// which one the URL points at (#slide-3) comes from story-slides.js.

import { el, fetchJson, formatDate, isValidSlug, safeUrl } from "./common.js";
import {
  buildSlides,
  clampSlide,
  hashForSlide,
  neighbours,
  slideFromHash,
} from "./story-slides.js";

const root = document.getElementById("story");
const LETTERS = ["A", "B", "C", "D", "E"];

function showMessage(text) {
  root.replaceChildren(
    el("p", { class: "notice", text }),
    el("p", {}, el("a", { href: "./" }, "← Back to all stories")),
  );
}

// --- Story sections ----------------------------------------------------------

function header(story, hasQuiz) {
  const meta = [
    story.topic && el("span", { class: "tag", text: story.topic }),
    story.published_at && el("span", { text: formatDate(story.published_at) }),
    story.reading_level != null &&
      el("span", { text: `Reading level: grade ${Math.round(Number(story.reading_level))}` }),
  ];
  return el("header", {},
    el("a", { class: "back", href: "./" }, "← All stories"),
    el("h1", { text: story.kid_title }),
    el("div", { class: "meta" }, meta),
    hasQuiz && el("p", { class: "skip-to-quiz" }, el("a", { href: "#quiz-heading" }, "Skip to the quiz")),
  );
}

function figure(story) {
  const src = safeUrl(story.image_url);
  if (!src) return null;
  return el("figure", {},
    el("img", { src, alt: story.image_alt || "", referrerpolicy: "no-referrer" }),
    story.image_credit && el("figcaption", { text: `Image: ${story.image_credit}` }),
  );
}

/** The short credit line under the slides, so it's visible on every slide. */
function creditLine(story) {
  const link = safeUrl(story.source_url);
  const title = story.source_title || "the original article";
  const publisher = story.publisher_name || "the original publisher";
  const endorser = publisher.startsWith("NASA") ? "NASA" : publisher;
  return el("p", { class: "slide-credit" },
    "Based on ",
    link ? el("a", { href: link, rel: "noopener noreferrer", target: "_blank" }, `“${title}”`) : `“${title}”`,
    `, ${publisher}. Summary and quiz written by AI. Not reviewed or endorsed by ${endorser}.`,
  );
}

function slideNode(story, slide, i, count) {
  return el("section", {
    class: `slide slide-${slide.kind}`,
    role: "group",
    "aria-roledescription": "slide",
    "aria-label": `${i + 1} of ${count}: ${slide.heading}`,
    tabindex: "-1",
  },
    slide.kind === "intro" && figure(story),
    el("h2", { text: slide.heading }),
    ...slide.text.map((p) => el("p", { class: slide.kind === "intro" ? "lead" : null, text: p })),
    slide.words.length > 0 &&
      el("div", { class: "box" },
        el("dl", {}, slide.words.flatMap((w) => [el("dt", { text: w.term }), el("dd", { text: w.definition })]))),
    slide.kind === "quiz" && el("a", { class: "button", href: "#quiz-heading" }, "Start the quiz ↓"),
  );
}

/**
 * The slideshow: one slide at a time with Back / Next, a progress bar,
 * arrow keys (while focus is inside it) and swipe. "Show all" shows every
 * slide as one page (also what printing shows). Never moves by itself.
 */
function slideshow(story, slides) {
  const count = slides.length;
  let index = slideFromHash(location.hash, count);
  let showAll = false;

  const nodes = slides.map((slide, i) => slideNode(story, slide, i, count));
  const label = el("span", { class: "slide-label" });
  const position = el("span", { class: "slide-position" });
  const bar = el("div", { class: "slide-bar", "aria-hidden": "true" }, slides.map(() => el("span")));
  const toggle = el("button", { type: "button", class: "button-outline small", "aria-pressed": "false" }, "Show all");
  const back = el("button", { type: "button", class: "button-outline" }, "← Back");
  const next = el("button", { type: "button", class: "button" }, "Next →");
  const nav = el("div", { class: "slide-nav" }, back, next);
  const live = el("p", { class: "visually-hidden", "aria-live": "polite" });
  const stage = el("div", { class: "slide-stage" }, nodes);

  function render(moveFocus) {
    nodes.forEach((node, i) => { node.hidden = !showAll && i !== index; });
    [...bar.children].forEach((seg, i) => seg.classList.toggle("done", i <= index));
    label.textContent = showAll ? "The whole story" : slides[index].label;
    position.textContent = showAll ? "" : `${index + 1} of ${count}`;
    bar.hidden = showAll;
    nav.hidden = showAll;
    back.disabled = index === 0;
    next.disabled = index === count - 1;
    toggle.textContent = showAll ? "Show as slides" : "Show all";
    toggle.setAttribute("aria-pressed", showAll ? "true" : "false");
    if (moveFocus) {
      live.textContent = showAll ? "" : `Slide ${index + 1} of ${count}: ${slides[index].heading}`;
      const target = nodes[showAll ? 0 : index];
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest" });
    }
  }

  function go(to) {
    const target = clampSlide(to, count);
    if (showAll || target === index) return;
    index = target;
    history.replaceState(null, "", location.pathname + location.search + hashForSlide(index));
    render(true);
  }

  back.addEventListener("click", () => go(index - 1));
  next.addEventListener("click", () => go(index + 1));
  toggle.addEventListener("click", () => { showAll = !showAll; render(true); });

  const deck = el("section", { class: "slideshow", "aria-label": "Story slides", "aria-roledescription": "slideshow" },
    el("div", { class: "slide-toolbar" }, el("p", { class: "slide-status" }, label, position), toggle),
    bar,
    stage,
    nav,
    live,
    creditLine(story),
  );

  // Arrow keys only while focus is inside the slideshow, never page-wide.
  deck.addEventListener("keydown", (event) => {
    if (showAll || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowRight") { go(index + 1); event.preventDefault(); }
    if (event.key === "ArrowLeft") { go(index - 1); event.preventDefault(); }
  });

  // Swipe left or right on touch screens. Mostly-vertical moves still scroll.
  let startX = null;
  let startY = null;
  stage.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") return;
    startX = event.clientX;
    startY = event.clientY;
  });
  stage.addEventListener("pointerup", (event) => {
    if (startX === null) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    startX = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
  });
  stage.addEventListener("pointercancel", () => { startX = null; });

  render(false);
  return deck;
}

/** Newer / older story links and up to 3 more on the same topic. */
function moreStories(story, list) {
  const { newer, older, related } = neighbours(list, story.slug, story.topic);
  const href = (s) => `story.html?slug=${encodeURIComponent(s.slug)}`;
  const valid = (s) => s && isValidSlug(s.slug) && s.kid_title;
  const relatedValid = related.filter(valid);
  if (!valid(newer) && !valid(older) && relatedValid.length === 0) return null;
  return el("section", { class: "more-stories", "aria-labelledby": "more-heading" },
    el("h2", { id: "more-heading", text: relatedValid.length ? `More about ${story.topic}` : "More stories" }),
    relatedValid.length > 0 &&
      el("ul", { class: "rows" },
        relatedValid.map((s) =>
          el("li", { class: "row-card" },
            el("a", { class: "row-link", href: href(s) },
              el("span", { class: "row-text" },
                el("span", { class: "row-meta", text: formatDate(s.published_at) }),
                el("span", { class: "row-title", text: s.kid_title })))))),
    el("nav", { class: "story-pager", "aria-label": "Newer and older stories" },
      valid(newer) && el("a", { class: "pager-link newer", href: href(newer) },
        el("span", { class: "pager-label", text: "← Newer story" }), el("span", { text: newer.kid_title })),
      valid(older) && el("a", { class: "pager-link older", href: href(older) },
        el("span", { class: "pager-label", text: "Older story →" }), el("span", { text: older.kid_title })),
    ),
  );
}

function creditBox(story) {
  const link = safeUrl(story.source_url);
  const title = story.source_title || "the original article";
  const publisher = story.publisher_name || "the original publisher";
  return el("section", { "aria-labelledby": "credit-heading" },
    el("h2", { id: "credit-heading", text: "Where this story comes from" }),
    el("div", { class: "box credit-box" },
      el("p", {},
        "Based on ",
        link ? el("a", { href: link, rel: "noopener noreferrer", target: "_blank" }, `“${title}”`) : `“${title}”`,
        `, ${publisher}.`,
      ),
      el("p", { text: `Summary and quiz written by AI and checked by a person. Not reviewed or endorsed by ${publisher.startsWith("NASA") ? "NASA" : publisher}.` }),
      story.image_credit && el("p", { text: `Image: ${story.image_credit}` }),
    ),
  );
}

// --- Quiz --------------------------------------------------------------------

function quiz(questions) {
  const valid = (Array.isArray(questions) ? questions : []).filter(
    (q) => q && q.prompt && Array.isArray(q.options) &&
      Number.isInteger(q.correct_index) && q.correct_index >= 0 && q.correct_index < q.options.length,
  );
  if (valid.length === 0) return null;

  const section = el("section", { "aria-labelledby": "quiz-heading" });
  const score = el("p", { class: "score", role: "status", "aria-live": "polite" });
  let answered = 0;
  let correct = 0;

  function updateScore() {
    if (answered === 0) {
      score.textContent = `Answer all ${valid.length} questions to see your score.`;
      return;
    }
    if (answered < valid.length) {
      score.textContent = `${correct} correct so far · ${valid.length - answered} to go`;
      return;
    }
    const cheer = correct === valid.length ? "Perfect score! 🌍" : correct >= valid.length / 2 ? "Nice work!" : "Good try! Read the story again and have another go.";
    score.textContent = `You got ${correct} out of ${valid.length}. ${cheer}`;
    retry.hidden = false;
  }

  function question(q, n) {
    const feedback = el("p", { class: "feedback", "aria-live": "polite" });
    const buttons = q.options.map((option, i) =>
      el("button", { type: "button", class: "option", onclick: () => choose(i) },
        el("span", { class: "letter", "aria-hidden": "true", text: LETTERS[i] }),
        el("span", { text: option }),
        el("span", { class: "mark", "aria-hidden": "true" }),
      ),
    );

    function choose(picked) {
      const right = picked === q.correct_index;
      answered += 1;
      if (right) correct += 1;

      buttons.forEach((b, i) => {
        b.disabled = true;
        if (i === q.correct_index) {
          b.classList.add("correct");
          b.querySelector(".mark").textContent = "✓";
          b.setAttribute("aria-label", `${q.options[i]} (correct answer)`);
        } else if (i === picked) {
          b.classList.add("wrong");
          b.querySelector(".mark").textContent = "✗";
          b.setAttribute("aria-label", `${q.options[i]} (your answer, not correct)`);
        }
      });

      feedback.replaceChildren(
        right
          ? el("strong", { class: "good", text: "Correct! " })
          : el("strong", { class: "bad", text: `Not quite. The answer is ${LETTERS[q.correct_index]}. ` }),
        q.explanation || "",
      );
      updateScore();
    }

    return el("fieldset", { class: "question" },
      el("legend", { text: `${n + 1}. ${q.prompt}` }),
      el("div", { class: "options" }, buttons),
      feedback,
    );
  }

  const list = el("div");
  const retry = el("button", { type: "button", class: "button", hidden: true, onclick: reset }, "Try again");

  function reset() {
    answered = 0;
    correct = 0;
    retry.hidden = true;
    list.replaceChildren(...valid.map(question));
    updateScore();
    list.querySelector(".option")?.focus();
  }

  section.append(
    el("h2", { id: "quiz-heading", text: "Quiz time" }),
    el("p", { class: "intro", text: "Pick one answer for each question. Everything you need is in the story above." }),
    list,
    el("div", { class: "box score-box" }, score, retry),
  );
  list.replaceChildren(...valid.map(question));
  updateScore();
  return section;
}

// --- Page --------------------------------------------------------------------

async function main() {
  const slug = new URLSearchParams(location.search).get("slug");
  if (!isValidSlug(slug)) {
    showMessage("We couldn't find that story.");
    return;
  }

  let story;
  try {
    story = await fetchJson(`data/stories/${slug}.json`);
  } catch (err) {
    console.error(err);
    showMessage("We couldn't find that story. It may have moved.");
    return;
  }

  document.title = `${story.kid_title} · KidNews Earth`;
  story.slug = slug;
  const quizSection = quiz(story.questions);
  const slides = buildSlides(story, { hasQuiz: Boolean(quizSection) });
  root.replaceChildren(
    header(story, Boolean(quizSection)),
    slides.length > 0 ? slideshow(story, slides) : el("p", { class: "notice", text: "This story has no text yet." }),
    quizSection,
    creditBox(story),
  );
  root.removeAttribute("aria-busy");

  // Links to other stories need the index; the story still works without it.
  try {
    const index = await fetchJson("data/index.json");
    const more = moreStories(story, index.stories);
    if (more) root.append(more);
  } catch (err) {
    console.error(err);
  }
}

main();
