// Tests for web/js/quiz.js. Run with: node --test "tests/web/*.test.mjs"

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  answer,
  countRight,
  nextQuestion,
  results,
  scoreMessage,
  startQuiz,
  validQuestions,
} from "../../web/js/quiz.js";

const Q = (prompt, correct_index = 1) => ({
  prompt,
  options: ["Snow", "Rain", "Wind", "Sun"],
  correct_index,
  explanation: `Because of ${prompt}.`,
});
const QUESTIONS = [Q("one"), Q("two", 0), Q("three", 3)];

test("validQuestions drops broken questions", () => {
  const broken = [
    null,
    { prompt: "", options: ["a", "b"], correct_index: 0 },
    { prompt: "No options", options: [], correct_index: 0 },
    { prompt: "One option", options: ["a"], correct_index: 0 },
    { prompt: "Index out of range", options: ["a", "b"], correct_index: 2 },
    { prompt: "Not an integer", options: ["a", "b"], correct_index: "1" },
    { prompt: "Blank option", options: ["a", " "], correct_index: 0 },
    { prompt: "Too many", options: ["a", "b", "c", "d", "e", "f"], correct_index: 0 },
  ];
  assert.deepEqual(validQuestions([...broken, Q("good")]).map((q) => q.prompt), ["good"]);
  assert.deepEqual(validQuestions("nope"), []);
});

test("a full quiz: answer, next, score screen", () => {
  let state = startQuiz(QUESTIONS.length);
  assert.deepEqual(state, { index: 0, answers: [null, null, null] });

  state = answer(state, 1); // right
  state = nextQuestion(state);
  state = answer(state, 2); // wrong (answer is 0)
  state = nextQuestion(state);
  state = answer(state, 3); // right
  state = nextQuestion(state);

  assert.equal(state.index, 3, "the score screen");
  assert.equal(countRight(QUESTIONS, state), 2);
  const r = results(QUESTIONS, state);
  assert.deepEqual(r.map((x) => [x.picked, x.right]), [[1, true], [2, false], [3, true]]);
  assert.equal(r[1].explanation, "Because of two.");
});

test("an answer can't be changed, and Next waits for an answer", () => {
  let state = startQuiz(2);
  assert.equal(nextQuestion(state), state, "no answer yet");
  state = answer(state, 0);
  assert.equal(answer(state, 1).answers[0], 0, "second click ignored");
  state = nextQuestion(nextQuestion(state));
  assert.equal(state.index, 1, "can't skip the unanswered second question");
});

test("answering on the score screen does nothing", () => {
  const done = { index: 1, answers: [0] };
  assert.equal(answer(done, 2), done);
  assert.equal(nextQuestion(done), done);
});

test("scoreMessage for perfect, good and low scores", () => {
  assert.match(scoreMessage(5, 5), /Perfect/);
  assert.match(scoreMessage(3, 5), /Nice work/);
  assert.match(scoreMessage(1, 5), /Good try/);
  assert.match(scoreMessage(0, 0), /Nice work|Good try/);
});
