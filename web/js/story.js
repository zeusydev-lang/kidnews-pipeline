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
import {
  LETTERS,
  answer,
  countRight,
  nextQuestion,
  results,
  scoreMessage,
  startQuiz,
  validQuestions,
} from "./quiz.js";

const root = document.getElementById("story");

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

  /** Back to the first slide, as slides (used by the quiz's "Read the story again"). */
  deck.restart = () => {
    showAll = false;
    index = 0;
    history.replaceState(null, "", location.pathname + location.search);
    render(true);
  };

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

/**
 * The quiz as slides: one question at a time, instant feedback with the
 * explanation, then a score screen with Try again and a review of every
 * answer. Printing shows all the questions. Nothing is saved or sent.
 */
function quiz(questions, { onReread = null } = {}) {
  const valid = validQuestions(questions);
  if (valid.length === 0) return null;
  const count = valid.length;
  let state = startQuiz(count);

  const heading = el("h2", { id: "quiz-heading", tabindex: "-1", text: "Quiz time" });
  const status = el("p", { class: "quiz-status" });
  const dots = el("ol", { class: "quiz-dots" });
  const stage = el("div", { class: "quiz-stage" });
  const live = el("p", { class: "visually-hidden", "aria-live": "polite" });

  function dotList() {
    return results(valid, state).map((r, i) => {
      let kind = "pending";
      let text = "not answered yet";
      if (r.answered) [kind, text] = r.right ? ["right", "right"] : ["wrong", "not right"];
      else if (i === state.index) [kind, text] = ["current", "this question"];
      return el("li", { class: `dot ${kind}` },
        el("span", { "aria-hidden": "true", text: kind === "right" ? "✓" : kind === "wrong" ? "✗" : String(i + 1) }),
        el("span", { class: "visually-hidden", text: `Question ${i + 1}: ${text}` }));
    });
  }

  function questionCard() {
    const i = state.index;
    const q = valid[i];
    const picked = state.answers[i];
    const answered = picked !== null;
    const buttons = q.options.map((option, k) => {
      const isRight = k === q.correct_index;
      const isPicked = k === picked;
      let cls = "option";
      let mark = "";
      let label = null;
      if (answered && isRight) { cls += " correct"; mark = "✓"; label = `${option} (correct answer)`; }
      else if (answered && isPicked) { cls += " wrong"; mark = "✗"; label = `${option} (your answer, not correct)`; }
      return el("button", {
        type: "button",
        class: cls,
        disabled: answered,
        "aria-label": label,
        onclick: () => {
          state = answer(state, k);
          live.textContent = k === q.correct_index
            ? "Yes, that's right!"
            : `Not quite. The answer is ${LETTERS[q.correct_index]}: ${q.options[q.correct_index]}.`;
          render("next");
        },
      },
        el("span", { class: "letter", "aria-hidden": "true", text: LETTERS[k] }),
        el("span", { text: option }),
        el("span", { class: "mark", "aria-hidden": "true", text: mark }));
    });

    const right = answered && picked === q.correct_index;
    const last = i === count - 1;
    return el("div", { class: "quiz-card" },
      el("fieldset", { class: "question" },
        el("legend", { class: "question-prompt", tabindex: "-1", text: q.prompt }),
        el("div", { class: "options" }, buttons)),
      answered &&
        el("div", { class: `feedback-box ${right ? "good" : "bad"}` },
          el("p", { class: "feedback-title", text: right ? "Yes, that's right!" : `Not quite. The answer is ${LETTERS[q.correct_index]}.` }),
          q.explanation && el("p", { text: q.explanation })),
      answered
        ? el("button", {
          type: "button",
          class: "button quiz-next",
          onclick: () => { state = nextQuestion(state); render(state.index >= count ? "score" : "question"); },
        }, last ? "See my score" : "Next question →")
        : el("p", { class: "quiz-hint", text: "Pick an answer to continue." }),
    );
  }

  function scoreScreen() {
    const right = countRight(valid, state);
    return el("div", { class: "score-screen" },
      el("div", { class: "box score-box" },
        el("p", { class: "score-big", "aria-hidden": "true", text: `${right}/${count}` }),
        el("h3", { class: "score-title", tabindex: "-1", text: `You got ${right} out of ${count}` }),
        el("p", { text: scoreMessage(right, count) }),
        el("div", { class: "score-actions" },
          el("button", {
            type: "button",
            class: "button-outline",
            onclick: () => { state = startQuiz(count); render("question"); },
          }, "Try again"),
          onReread && el("button", { type: "button", class: "button", onclick: onReread }, "Read the story again"))),
      el("h3", { text: "Your answers" }),
      el("ol", { class: "review" },
        results(valid, state).map((r) =>
          el("li", { class: r.right ? "right" : "wrong" },
            el("span", { class: "review-mark", "aria-hidden": "true", text: r.right ? "✓" : "✗" }),
            el("div", {},
              el("p", { class: "review-prompt", text: r.prompt }),
              el("p", { text: `Your answer: ${r.options[r.picked]}${r.right ? " (right)" : ""}` }),
              !r.right && el("p", { class: "review-answer", text: `Answer: ${r.options[r.correct_index]}` }))))),
      el("p", { class: "quiz-note", text: "Your score stays on this page. It isn't saved or sent anywhere." }),
    );
  }

  /** All questions with their options, shown only when printing. */
  const printList = el("ol", { class: "quiz-print" },
    valid.map((q) =>
      el("li", {},
        el("p", { text: q.prompt }),
        el("ol", { type: "A" }, q.options.map((o) => el("li", { text: o }))))));

  function render(focus = null) {
    const done = state.index >= count;
    const right = countRight(valid, state);
    status.textContent = done ? "Your score" : `Question ${state.index + 1} of ${count} · ${right} right so far`;
    dots.replaceChildren(...dotList());
    stage.replaceChildren(done ? scoreScreen() : questionCard());
    // A new question or the score screen: announce it and move focus to its
    // heading. (After an answer, the click handler announces the feedback.)
    if (focus === "question") {
      live.textContent = `Question ${state.index + 1} of ${count}`;
      stage.querySelector(".question-prompt")?.focus();
    }
    if (focus === "next") stage.querySelector(".quiz-next")?.focus();
    if (focus === "score") {
      live.textContent = `You got ${right} out of ${count}`;
      stage.querySelector(".score-title")?.focus();
    }
  }

  render();
  return el("section", { class: "quiz", "aria-labelledby": "quiz-heading" },
    heading,
    el("p", { class: "intro", text: "One question at a time. Everything you need is in the story above." }),
    status,
    dots,
    stage,
    live,
    printList,
  );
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
  const hasQuiz = validQuestions(story.questions).length > 0;
  const slides = buildSlides(story, { hasQuiz });
  const deck = slides.length > 0 ? slideshow(story, slides) : null;
  root.replaceChildren(
    header(story, hasQuiz),
    deck || el("p", { class: "notice", text: "This story has no text yet." }),
    quiz(story.questions, { onReread: deck ? deck.restart : null }),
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
