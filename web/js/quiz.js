// Quiz logic with no DOM: which questions are usable, answering, the score
// and its message. Kept separate from story.js so it can be tested with Node
// (tests/web/quiz.test.mjs). Nothing here is saved or sent anywhere.

export const LETTERS = ["A", "B", "C", "D", "E"];

/** Questions with a prompt, 2-5 options and a correct_index that points at one of them. */
export function validQuestions(questions) {
  return (Array.isArray(questions) ? questions : []).filter(
    (q) =>
      q &&
      typeof q.prompt === "string" && q.prompt.trim() &&
      Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= LETTERS.length &&
      q.options.every((o) => typeof o === "string" && o.trim()) &&
      Number.isInteger(q.correct_index) && q.correct_index >= 0 && q.correct_index < q.options.length,
  );
}

/** A fresh quiz: on the first question, nothing answered. index === count means the score screen. */
export function startQuiz(count) {
  return { index: 0, answers: Array(count).fill(null) };
}

/** Record an answer for the current question. Later clicks on the same question are ignored. */
export function answer(state, picked) {
  if (state.index >= state.answers.length || state.answers[state.index] !== null) return state;
  const answers = state.answers.slice();
  answers[state.index] = picked;
  return { ...state, answers };
}

/** Move to the next question, or to the score screen after the last one. Only once answered. */
export function nextQuestion(state) {
  if (state.index >= state.answers.length || state.answers[state.index] === null) return state;
  return { ...state, index: state.index + 1 };
}

/** One entry per question: { prompt, options, picked, correct_index, right, answered, explanation }. */
export function results(questions, state) {
  return questions.map((q, i) => {
    const picked = state.answers[i];
    return {
      prompt: q.prompt,
      options: q.options,
      explanation: q.explanation || "",
      correct_index: q.correct_index,
      picked,
      answered: picked !== null,
      right: picked === q.correct_index,
    };
  });
}

export function countRight(questions, state) {
  return results(questions, state).filter((r) => r.right).length;
}

/** The cheer on the score screen. */
export function scoreMessage(right, total) {
  if (total > 0 && right === total) return "Perfect score! You really know this story.";
  if (right >= total / 2) return "Nice work! Look below to see the ones you missed.";
  return "Good try! Read the story again, then have another go.";
}
