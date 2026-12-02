# Design

## Context

`make_story` in `agent/run.py` runs the code checks, then calls `judge_story`. It catches `LlmError` and `StructuredOutputError` from that call and turns them into one failed `judge` result, then saves the draft. The unsafe-verdict stop sits after the judge call and raises `RunError`. `main()` already turns any `RunError` into "Run stopped: …" on standard error and exit status 1, and nothing is saved, because saving happens in `run()` after `make_story` returns. See proposal.md for why the behaviour changes.

`LlmError` messages carry only the error type and HTTP status. `StructuredOutputError` messages name the model class, the attempt count and the field problems, never the values. Both are safe to print in a public GitHub Actions log.

## Goals / Non-Goals

**Goals:**
- A judge failure ends the run the same way an unsafe verdict does: `RunError`, nothing saved, exit status 1.
- The failed Actions log says in one line that the judge failed and why.

**Non-Goals:**
- Changing which exceptions count as a judge failure.
- Printing tokens and cost for stopped runs. No stopped run prints them today. That's a separate improvement.
- Cleaning up old drafts that already have a failed `judge` result, or changing how the admin pages and `scripts/eval_report.py` show them.

## Decisions

1. **Raise `RunError` inside the existing `except` block, chained from the judge error.** The message will be: "The judge couldn't check the story, so it wasn't saved: <error>".
   - It reuses the path the unsafe verdict already takes, so `main()`, the exit status and "nothing saved" need no new code.
   - Chaining (`from err`) keeps the original traceback for local debugging.
   - *Alternative considered:* letting the judge error propagate uncaught. Rejected because `main()` catches `LlmError` and `StructuredOutputError` already, so the message would lose the "judge" context. That would make a failed Actions run harder to read than "Run stopped: The judge couldn't check the story…".
2. **Keep catching only `LlmError` and `StructuredOutputError`.** Any other exception from the judge (a bug) already propagates, ends the run with a traceback and saves nothing, which is the safe outcome.
3. **Stop before printing the check list.** The code checks are already computed but not printed when the judge fails. Printing them first would suggest a partly checked story is fine. The stop message is enough.
4. **Dry runs stop too.** `--dry-run` runs the same `make_story`, so a judge failure raises there as well. A dry run is for checking the full pipeline, so seeing the failure is the useful outcome.
5. **Test the two failure kinds separately.**
   - *No valid answer:* the fake Claude server replies with text on every judge attempt, which raises `StructuredOutputError` after two tries.
   - *API error:* `judge_story` is monkeypatched to raise `LlmError`, because the fake server can only answer HTTP 200.
   - Both tests assert the `RunError` message and that the article isn't stored.

## Risks / Trade-offs

- **A permanent judge failure blocks an article forever:** for example, a story with more than 30 claims (see proposal). → The article is skipped, not stuck: the next day's newer article is drafted normally. The real fix is tracked in #31.
- **A long judge outage means no drafts for several days.** → Each day's failed "Daily story" run is visible in GitHub Actions with the reason, and the article is retried automatically once the judge works again.
- **Existing tests and docs encode the old behaviour.** → The tasks rewrite `test_judge_failure_is_flagged_not_fatal` first (it must fail before the code changes), and update the code comment, `docs/OPERATIONS.md` and the judge spec's Purpose line.

## Migration Plan

There's no data migration. Deploying is merging to `main`, since the next scheduled draft job uses the new code. To roll back, revert the commit.
