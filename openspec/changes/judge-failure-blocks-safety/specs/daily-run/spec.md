# Spec Delta

## MODIFIED Requirements

### Requirement: Stop the run without saving on hard failures

The run SHALL stop with nothing saved when: the judge marks the story unsafe; the judge fails to return a verdict, through an API error or no valid answer; NASA wording is still there after the one rewrite; spending passes the cap; the feed can't be fetched or read; the model call or structured answer fails for the writer; a requested `--url` isn't in the feed; or the story's slug is already taken.

#### Scenario: Unsafe story

- **WHEN** the judge marks the story unsafe, with the note "Graphic injury details."
- **THEN** the run stops with "The judge marked the story unsafe for kids, so it wasn't saved", including the note, and the article is not stored

#### Scenario: Judge gives no valid answer

- **WHEN** the judge replies with text instead of calling `final_answer`, on both attempts
- **THEN** the run stops with a message saying the judge couldn't check the story so it wasn't saved, naming the judge's error; nothing is saved, the article is not stored, and the command exits with status 1

#### Scenario: Judge call fails

- **WHEN** the call to the judge fails with an API error
- **THEN** the run stops with a message saying the judge couldn't check the story so it wasn't saved, naming the error type; nothing is saved, the article is not stored, and the command exits with status 1

#### Scenario: Next run retries the article

- **WHEN** a run stopped because the judge failed, and the next run finds the same article newest in the feed
- **THEN** the next run picks that article again, because it was never stored

#### Scenario: Slug already used

- **WHEN** another story already has the slug made from this story's title
- **THEN** the run stops with "another story already has this title's slug." and exit status 1

## REMOVED Requirements

### Requirement: Flag judgment calls and keep the draft

**Reason**: A judge failure no longer flags and keeps the draft; it stops the run (see "Stop the run without saving on hard failures"). The rest of this requirement continues as "Flag failed checks and keep the draft", without the judge-failure sentence and scenario.
**Migration**: None. The other flagged checks behave as before.

## ADDED Requirements

### Requirement: Flag failed checks and keep the draft

Failed grounding, quiz answerability, tone and code checks SHALL be saved as failed results for the reviewer, not stop the run. A body below grade 5 SHALL produce a printed warning.

#### Scenario: Unsupported claim

- **WHEN** the judge marks the claim "Scientists think El Nino caused it." unsupported
- **THEN** the draft is saved, grounding fails, and the unsupported claim is stored with it
