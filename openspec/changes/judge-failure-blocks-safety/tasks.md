# Tasks

## 1. Tests first

- [x] 1.1 Rewrite `test_judge_failure_is_flagged_not_fatal` in `tests/test_agent_run.py` as `test_judge_failure_stops_without_saving`. The fake server answers the story and quiz, then text on every judge attempt; assert `RunError` matching "judge couldn't check the story" and that `stories.find_existing` returns `None` for the article. Run `uv run pytest tests/test_agent_run.py -k judge_failure` and confirm it **fails** against the current code.
- [x] 1.2 Add `test_judge_api_error_stops_without_saving`: monkeypatch `agent_run.judge_story` to raise `LlmError("LLM call failed: APIError (HTTP 529)")`; assert `RunError` naming the judge and "HTTP 529", and that the article isn't stored. Run `uv run pytest tests/test_agent_run.py -k judge_api_error` and confirm it **fails** against the current code.

## 2. Stop the run on a judge failure

- [x] 2.1 In `make_story` (`agent/run.py`), replace the failed-`judge` result in the `except (LlmError, StructuredOutputError)` block with `raise RunError("The judge couldn't check the story, so it wasn't saved: <error>") from err`, and rewrite the comment above it to say a judge failure stops the run because safety is part of the judge. Verify with `uv run pytest tests/test_agent_run.py`: both new tests pass, and `test_unsupported_claim_is_flagged_but_saved`, `test_unsafe_story_is_not_saved` and `test_eval_results_are_saved_with_the_draft` still pass.
- [x] 2.2 Update the paragraph after the checks table in `docs/OPERATIONS.md`: a judge failure now stops the run with nothing saved, the failed Actions run names the error, and the next run retries the article. Verify that `grep -n "judge. flag" docs/OPERATIONS.md` finds nothing.
- [x] 2.3 Edit the Purpose of `openspec/specs/judge/spec.md`: replace "flagging a judge failure" with "stopping the run when the judge fails". Verify that `openspec validate --specs` passes.

## 3. Integration check

- [x] 3.1 Run the full checks: `uv run ruff check .`, `uv run ruff format --check .` and `uv run pytest` (with `.env.test`, so the database tests run). Verify all pass, then run `openspec validate judge-failure-blocks-safety --type change`.

## Workflow follow-up

- Open a PR that closes #25 and mentions #31 for the 30-claim limit.
- After merge, archive the change with `/opsx:archive judge-failure-blocks-safety` so the daily-run spec picks up the delta.
- The KidNews course materials (lesson 3, the system map and the glossary, in `C:\zeusy\portfolio-learning\kidnews`) list the three things that stop a run. Add "the judge fails" once this is live.
