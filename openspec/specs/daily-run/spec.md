# daily-run Specification

## Purpose

The daily run is the draft job: one command that takes the article chosen by ingest, has the writer produce a story and quiz, runs the code checks and the judge, and saves the result as a draft with every check result, ready for a person to review. It decides which failures stop the run with nothing saved and which are only flagged, enforces a spending cap, and reports the outcome through its exit status. How articles are chosen, how the writing and judging work, and how drafts are stored belong to the ingest, story-writing, judge and story-store capabilities.

## Requirements

### Requirement: Produce and save one draft per run

The system SHALL take the chosen article, write and check its story and quiz, judge them, and save a draft with the story, quiz, source details and all check results. It SHALL print the article, the reading level and topic, any warnings, each check's result, and the tokens and cost used.

#### Scenario: Draft saved

- **WHEN** the run completes with a valid story, quiz and verdict
- **THEN** a draft is stored with its kid title, slug, image description and credit, the private source text, the writer model, the prompt version, a reading level and four quiz questions

#### Scenario: Nothing new

- **WHEN** ingest finds no article that isn't stored yet
- **THEN** the run makes no model call, saves nothing and exits with status 0

### Requirement: Record seven check results with every draft

The system SHALL record the three code checks on the final story and quiz (reading_level, attribution, glossary_used), followed by the judge's results (grounding, quiz_answerable, safety, tone), and save them with the draft. The reading_level check SHALL pass only for a body between grade 5 and 9.5. Code checks SHALL record no judge model, and judge checks SHALL record the judge model's name.

#### Scenario: Seven results saved

- **WHEN** a draft is saved after a normal run
- **THEN** its check results are reading_level, attribution, glossary_used, grounding, quiz_answerable, safety and tone, in that order

#### Scenario: Very simple story

- **WHEN** the body reads at about grade 3
- **THEN** the reading_level result fails, the draft is still saved, and every other check passes

#### Scenario: Who ran each check

- **WHEN** the saved results are read
- **THEN** reading_level has no judge model, and grounding names the judge model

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

### Requirement: Flag failed checks and keep the draft

Failed grounding, quiz answerability, tone and code checks SHALL be saved as failed results for the reviewer, not stop the run. A body below grade 5 SHALL produce a printed warning.

#### Scenario: Unsupported claim

- **WHEN** the judge marks the claim "Scientists think El Nino caused it." unsupported
- **THEN** the draft is saved, grounding fails, and the unsupported claim is stored with it

### Requirement: Enforce a spending cap per run

The run SHALL add up the cost of every model call, writer and judge, and stop as soon as the total passes `DAILY_SPEND_CAP_USD` (default $0.25), checking after each answer. The cap SHALL only apply to models with a known price.

#### Scenario: Over the cap

- **WHEN** the first story answer alone costs $0.50 and the cap is $0.25
- **THEN** the run stops with a budget error before writing the quiz, and nothing is saved

### Requirement: Dry run

With `--dry-run`, the system SHALL do every step, including the model calls and checks, then print the draft as JSON without its source text and save nothing.

#### Scenario: Dry run saves nothing

- **WHEN** the run is started with `--dry-run`
- **THEN** it returns the draft, and the article is still not stored afterwards

### Requirement: Report the outcome by exit status

The command SHALL exit with status 0 when a draft is saved, when there's nothing new, and when the article turns out to be already stored at save time. It SHALL exit with status 1, printing "Run stopped: …" to standard error, for every stopping failure.

#### Scenario: Failure exit

- **WHEN** the run raises a run error
- **THEN** the command prints the reason and exits with status 1

#### Scenario: Article stored meanwhile

- **WHEN** saving fails because the article was stored by another run after it was chosen
- **THEN** the command prints "Already stored: …" and exits with status 0
