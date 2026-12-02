# story-store Specification

## Purpose

The story store keeps every article's story, quiz and check results in Postgres, and guards their lifecycle: a story starts as a draft, a person approves or rejects it, and only approved stories can be published. All reads and writes go through one business layer. Each part of the system uses its own database login with only the rights its job needs, and the database itself enforces the status rules, so a bug in the code fails loudly instead of skipping the human review. What the writer produces, and how the publish job and admin pages use the store, belong to other capabilities.

## Requirements

### Requirement: Validate a draft before saving

The system SHALL validate every draft before it reaches the database. Text fields SHALL be trimmed, required text SHALL be non-empty, and unknown fields, including `status`, SHALL be refused. The source URL SHALL be http or https. The slug SHALL be lowercase letters and digits separated by single hyphens. The topic, if given, SHALL be one of the fixed topics.

#### Scenario: Valid draft

- **WHEN** a draft has every required field, a valid slug and a valid quiz
- **THEN** it passes validation

#### Scenario: Whitespace trimmed

- **WHEN** the kid title is "  Why Glaciers Melt  "
- **THEN** it is stored as "Why Glaciers Melt"

#### Scenario: Empty text

- **WHEN** the kid title, summary or body is only spaces
- **THEN** validation fails

#### Scenario: Status supplied

- **WHEN** a draft includes `status = "approved"`
- **THEN** validation fails because status is not a draft field

#### Scenario: Bad slug

- **WHEN** the slug has capitals, a double hyphen, a leading hyphen, spaces or an emoji
- **THEN** validation fails

#### Scenario: Non-web source URL

- **WHEN** the source URL is `javascript:alert(1)`
- **THEN** validation fails

### Requirement: Validate the quiz

A quiz SHALL have 4 or 5 questions with no repeated prompt, ignoring case. Each question SHALL have exactly 4 options, none empty and none repeated ignoring case, a correct index pointing at one of them, and a non-empty explanation. The database SHALL also refuse a quiz that isn't an array of 4 to 5 questions.

#### Scenario: Question count

- **WHEN** a quiz has 3 or 6 questions
- **THEN** validation fails, and a quiz with 5 questions passes

#### Scenario: Correct index out of range

- **WHEN** a question's correct index is -1 or 4
- **THEN** validation fails

#### Scenario: Bad options

- **WHEN** a question has 3 or 5 options, two options that differ only in case, or an empty option
- **THEN** validation fails

#### Scenario: Repeated questions

- **WHEN** a quiz repeats the same question
- **THEN** validation fails

### Requirement: Save a draft with its quiz and check results, all or nothing

The system SHALL save a story, its quiz and its check results in one transaction, using the agent login, and return the new story id. Every new story SHALL start as a draft. If any insert fails, nothing SHALL be saved.

#### Scenario: Draft saved

- **WHEN** a valid draft is saved
- **THEN** reading it back shows status draft, the publisher "NASA Earth Observatory", its concepts and its quiz questions with their correct indexes

#### Scenario: Quiz refused by the database

- **WHEN** a draft whose quiz has only 3 questions bypasses Python validation and is saved
- **THEN** the database refuses the quiz and the story is not saved either

### Requirement: Refuse duplicate articles and slugs

The system SHALL store each article once per publisher, identified by its source URL, and SHALL keep slugs unique across all stories. Before any model call, the caller SHALL be able to check whether an article is already stored.

#### Scenario: Same article twice

- **WHEN** a draft is saved for an article that is already stored, even with a different slug
- **THEN** saving fails with a duplicate-story error

#### Scenario: Slug already used

- **WHEN** a draft for a new article uses a slug another story already has
- **THEN** saving fails with a slug-taken error

#### Scenario: Checking for an existing article

- **WHEN** the caller asks whether an article is stored
- **THEN** it gets the story id for a stored article, and nothing for an unseen URL

### Requirement: Enforce the status lifecycle in the database

The database SHALL only allow these status changes: draft → approved, draft → rejected and approved → published. New stories SHALL start as draft. Every other change SHALL be refused for every login, including the owner. The database SHALL set the approval and publish times itself.

#### Scenario: New story inserted with another status

- **WHEN** even the owner login inserts a story with status published
- **THEN** the database refuses it

#### Scenario: Skipping or going back

- **WHEN** even the owner login sets a draft to published, or an approved story back to draft
- **THEN** the database refuses the change

#### Scenario: Times set by the database

- **WHEN** a story is approved, and later published
- **THEN** its approval time, and later its publish time, are filled in automatically

### Requirement: Approve and reject drafts

The system SHALL let the admin login approve a draft, or reject it with a reason. The reason SHALL be trimmed and stored as review notes, and an empty reason SHALL be refused before the database is touched. Approving or rejecting a story that isn't a draft SHALL fail with an invalid-status-change error, and an unknown id SHALL fail with a not-found error.

#### Scenario: Approve a draft

- **WHEN** a draft is approved
- **THEN** its status is approved and it has an approval time

#### Scenario: Reject with a reason

- **WHEN** a draft is rejected with "  Too hard for grade 6  "
- **THEN** its status is rejected and its review notes are "Too hard for grade 6"

#### Scenario: Reject without a reason

- **WHEN** a draft is rejected with an empty or blank reason
- **THEN** the rejection is refused and the story stays a draft

#### Scenario: Wrong starting status

- **WHEN** an approved story is approved again or rejected, or a rejected story is approved
- **THEN** the action fails with an invalid status change

#### Scenario: Unknown story

- **WHEN** an id that doesn't exist is approved or looked up
- **THEN** the action fails with story not found

#### Scenario: Approving without content

- **WHEN** a draft without its kid title, summary, body or slug is approved
- **THEN** the database refuses it, and the action fails with an invalid status change

### Requirement: List and read stories for review

The system SHALL list stories newest first, optionally only those with one status, up to a limit (100 unless the caller asks for more), without their long text fields. It SHALL return one story with every field, its publisher name and its quiz questions. It SHALL return a story's check results in the order they were saved.

#### Scenario: Filter by status

- **WHEN** one story is a draft and a newer one is rejected
- **THEN** listing drafts returns the first, listing rejected returns the second, and listing all returns the newer one first

### Requirement: Serve publishable stories through public fields only

The system SHALL give the publish login only approved and published stories, through a public view that contains no source text, review notes, text hash or model details. Approved stories SHALL come oldest approval first, and published stories newest publish time first. Marking a story published SHALL work only for an approved story.

#### Scenario: Publish flow

- **WHEN** one story is approved and another is still a draft
- **THEN** only the approved story is publishable, with its quiz and no private fields. After it is marked published it appears only among published stories, with a publish time

#### Scenario: Marking twice or marking a draft

- **WHEN** an already-published story or a never-approved draft is marked published
- **THEN** the action fails with an invalid status change

#### Scenario: Public view columns

- **WHEN** the columns of the public view are listed
- **THEN** they include the kid title, and not the source text, review notes, text hash, model or prompt version

### Requirement: Give each job only the database rights it needs

The system SHALL use a separate login for the agent, the admin pages and the publish job. The agent SHALL only read publishers, insert drafts, quizzes and check results, and read back the few columns needed to detect duplicates. The admin login SHALL read stories, quizzes and check results, and change only status and review notes. The publish login SHALL only read the public view and mark approved stories published. The owner login SHALL not be available to any of them.

#### Scenario: Agent limits

- **WHEN** the agent login tries to insert a story as approved, change a status, delete a story, read source text, read the public view, mark a story published, or read, update or delete check results
- **THEN** each attempt is refused for lack of privilege

#### Scenario: Admin limits

- **WHEN** the admin login tries to edit a story's body, insert a story, delete a story, mark a story published, or insert or delete check results
- **THEN** each attempt is refused for lack of privilege

#### Scenario: Publish limits

- **WHEN** the publish login tries to read source text or review notes, update a status directly, delete or insert a story, or read check results
- **THEN** each attempt is refused for lack of privilege

#### Scenario: Agent records check results

- **WHEN** the agent login inserts a check result for a story
- **THEN** the admin login can read it

#### Scenario: Missing connection setting

- **WHEN** a job asks for a login whose connection string isn't set
- **THEN** it fails with a message naming the missing setting and how to create it

### Requirement: Accept only the fixed topics

The system SHALL accept only the seven fixed topics: Weather, Water, Oceans and coasts, Ice and snow, Land and plants, Air and climate, Earth from space. The database SHALL refuse any other topic, and its list SHALL match the list in code.

#### Scenario: Seven distinct topics

- **WHEN** the topic list is read
- **THEN** it has seven distinct entries

#### Scenario: Database refuses another topic

- **WHEN** even the owner login sets a story's topic to "Forests"
- **THEN** the database refuses it

#### Scenario: Migration agrees with the code

- **WHEN** the topic constraint in the migration is compared with the code's list, and the old free-text topics are mapped
- **THEN** the constraint lists the same seven topics, and every old topic maps onto one of them

### Requirement: Set up the schema and logins repeatably

The migration runner SHALL apply every SQL file in name order, each in its own transaction, and SHALL stop at the first file that fails, leaving that file's changes unapplied. Every migration SHALL be safe to run again. The login setup SHALL turn on login for the three job roles with new random passwords, without printing them, and write their connection strings into a named env file. Running it again SHALL rotate all three.

#### Scenario: Failed migration

- **WHEN** a statement in a migration file fails
- **THEN** that file makes no changes, the runner reports it and exits with status 1

#### Scenario: Rotating logins

- **WHEN** the login setup runs again for the same env file
- **THEN** all three passwords change and the env file's three connection strings are replaced in place
