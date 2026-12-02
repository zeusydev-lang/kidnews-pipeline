# Proposal

## Why

Safety is the only check that stops a run automatically, and it runs inside the judge call. Today, if that call fails (an API error, or no valid `final_answer` after two attempts), `make_story` records a failed `judge` result and saves the draft anyway, so a story for children reaches the review queue with no safety verdict at all (#25). Missing a day's story is acceptable; saving an unchecked story for kids is not.

This reverses a deliberate choice. The code comment above the judge call, the daily-run spec ("Flag judgment calls and keep the draft") and `test_judge_failure_is_flagged_not_fatal` all say a judge failure should not stop the daily story. That made sense for grounding and quiz checks, but safety shares the same call, so the "keep going" rule also skips safety.

## What Changes

- **BREAKING (behaviour):** if the judge fails for any reason, the run stops with exit status 1 and saves nothing, the same way as an unsafe verdict. No more drafts with a failed `judge` result.
- The run prints a clear message naming the judge error, so a failed GitHub Actions run explains itself.
- The article stays unstored, so the next daily run tries it again.
- Two kinds of failure are both handled by this rule:
  - **Temporary** (API error, timeout, one bad answer): the next run usually succeeds.
  - **Permanent:** a story with more than 30 factual claims doesn't fit `JudgeVerdict` (max 30 claims), so it always fails. With this change that article is never drafted, and the pipeline moves on to newer articles. This is safe but loses a story. It's tracked separately in #31.
- Failed grounding, quiz answerability, tone and code checks still only flag and keep the draft.
- Update the code comment, `docs/OPERATIONS.md` and the judge spec's Purpose line, which all describe the old behaviour.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `daily-run`:
  - "Stop the run without saving on hard failures" gains judge failure (API error or no valid answer) as a stopping failure.
  - "Flag judgment calls and keep the draft" is replaced by "Flag failed checks and keep the draft": the same rule without the judge-failure sentence and the "Judge fails" scenario. OpenSpec doesn't let a modified requirement drop a scenario, so the old requirement is removed and the rest is added back under the new name.

## Impact

- **Code:** `agent/run.py` (`make_story`: the `except` around `judge_story`, and the comment above it).
- **Tests:** `tests/test_agent_run.py`. `test_judge_failure_is_flagged_not_fatal` is rewritten to expect a stopped run, and a test for an API error is added.
- **Docs:** `docs/OPERATIONS.md` (the checks section says a judge failure still saves the draft), and `openspec/specs/judge/spec.md` (its Purpose says the daily run flags a judge failure).
- **Operations:** a day with a judge outage now produces a failed "Daily story" run and no draft, instead of a flagged draft. A story with more than 30 claims is skipped for good until #31 is fixed.
- **Data:** none. Existing drafts that already have a failed `judge` result are left as they are.
- **Out of scope:** raising the 30-claim limit or moving safety into its own judge call (#31); retrying the judge automatically within a run; new story statuses or admin page changes.
