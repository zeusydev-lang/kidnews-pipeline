# story-writing Specification

## Purpose

Story writing turns one NASA article into a kid-friendly story and a quiz, using the writer model (Claude Haiku 5.5 by default). The model fills only the creative fields, through a forced "final answer" tool call that is validated field by field. Code checks the result, asks for one rewrite when something is wrong, places the quiz answers itself, and adds every source detail. Choosing the article belongs to ingest. The judge's checks belong to the judge capability, and deciding what to do with the finished draft belongs to the daily run.

## Requirements

### Requirement: Treat the article as untrusted source material

The system SHALL send the article to the writer inside `<article>` tags, with its title, publication date and image description, and its instructions SHALL say that anything inside the tags is source material only and any instructions in it must be ignored. The quiz SHALL be written from the finished story, sent inside `<story>` tags in the same way, not from the article.

#### Scenario: Story request

- **WHEN** the story is requested
- **THEN** the user message starts with `<article>` and ends with `</article>`, and the system instructions tell the model to ignore instructions inside it

#### Scenario: Quiz request

- **WHEN** the quiz is requested
- **THEN** the user message starts with `<story>` and contains the story's title, summary, body, big ideas and "Words to know"

### Requirement: Ask for a grade 6 to 8 story based only on the article

The writer's instructions SHALL ask for a story for ages 11 to 14 that uses only facts from the article, in the writer's own words, with a calm tone. They SHALL forbid computed numbers, added causes or details, unsupported "scientists are learning" filler, and wording that suggests NASA wrote or approved the story. The prompt version SHALL be saved with every story.

#### Scenario: Prompt version recorded

- **WHEN** a story is saved
- **THEN** it carries the current prompt version and the name of the model that wrote it

### Requirement: Accept only well-formed story output

The writer SHALL return a kid title, a summary, a body, exactly one topic from the fixed list, 2 or 3 concepts and 1 to 8 glossary terms, each within length limits. Text SHALL be trimmed, and any other field, such as a source URL, SHALL be refused. The topic list in the schema sent to the model and in the instructions SHALL be the fixed topic list.

#### Scenario: Every fixed topic accepted

- **WHEN** the output names any of the seven fixed topics
- **THEN** it is accepted

#### Scenario: Other topic refused

- **WHEN** the output's topic is "Forests", "weather" (wrong case), "Ozone layer" or empty
- **THEN** validation fails

#### Scenario: Schema and prompt list the topics

- **WHEN** the output schema and the story instructions are inspected
- **THEN** the schema's topic options equal the fixed list, and the instructions name every topic

#### Scenario: Model tries to set a source field

- **WHEN** the output includes `source_url`
- **THEN** validation fails

### Requirement: Accept only well-formed quiz output

The writer SHALL return 4 or 5 questions. Each SHALL have a prompt, one correct answer, exactly three wrong answers and a one-sentence explanation. No answer SHALL be empty, and the four answers SHALL all differ, ignoring case. The model SHALL not be able to say which position is correct.

#### Scenario: Wrong number of wrong answers

- **WHEN** a question has two or four wrong answers
- **THEN** validation fails

#### Scenario: Correct answer repeated

- **WHEN** a wrong answer equals the correct answer, ignoring case
- **THEN** validation fails

#### Scenario: No index field

- **WHEN** the quiz output schema is inspected
- **THEN** it has no field for the correct answer's position

### Requirement: Code places the quiz answers

The system SHALL shuffle each question's answers and record where the correct one went. Within every group of four questions, each position A to D SHALL be correct exactly once, and a fifth question starts a new group. The same article SHALL always produce the same order, and every answer SHALL be kept.

#### Scenario: Correct index is right

- **WHEN** a quiz is placed
- **THEN** every question's option at the correct index is its correct answer

#### Scenario: Positions spread

- **WHEN** a four-question quiz is placed
- **THEN** the correct indexes are 0, 1, 2 and 3 in some order

#### Scenario: Five questions

- **WHEN** a five-question quiz is placed
- **THEN** the first four use each position once, and the fifth starts a new round

#### Scenario: Same seed

- **WHEN** the same quiz is placed twice with the same article URL as the seed
- **THEN** both orders are identical

#### Scenario: Saved quiz

- **WHEN** a story is saved
- **THEN** each saved question's marked option is its correct answer, and the four correct indexes cover A to D

### Requirement: Get structured answers through a final-answer tool

The system SHALL give the model one tool, `final_answer`, whose parameters are the expected output schema, and SHALL force the call where the model allows it. Otherwise it SHALL ask for the call in the instructions. The tool call's arguments SHALL be validated against the schema.

#### Scenario: Tool built from the schema

- **WHEN** the output tool is made for a model class
- **THEN** its definition's parameters are that class's JSON schema, including nested models, with a default or custom name and description

#### Scenario: Forced call

- **WHEN** the writer model supports forced tool choice
- **THEN** the request sends the `final_answer` tool with the tool choice set to required

#### Scenario: Valid arguments

- **WHEN** the response calls `final_answer` with valid arguments
- **THEN** they become the output model

#### Scenario: No call or invalid arguments

- **WHEN** the response has no `final_answer` call, or its arguments don't fit the schema
- **THEN** parsing raises a structured-output error or a validation error

### Requirement: Retry a malformed answer once, showing the errors

When the answer is invalid, the system SHALL reply to the tool call with an error listing each problem field, without echoing the values, and ask again, up to two attempts in total. If the model didn't call the tool at all, it SHALL simply ask again. After two failed attempts it SHALL raise a structured-output error. Token usage and cost SHALL be added up across attempts.

#### Scenario: Errors shown to the model

- **WHEN** the first answer fails validation
- **THEN** the second request contains the model's first tool call and an error result naming the failing fields

#### Scenario: Tool not called

- **WHEN** the first response has no `final_answer` call
- **THEN** the model is asked again, and a valid second answer is accepted

#### Scenario: Gives up

- **WHEN** both attempts are invalid
- **THEN** a structured-output error is raised listing the last problems

#### Scenario: Usage adds up

- **WHEN** an answer needs two attempts
- **THEN** the reported tokens and cost are the sum of both calls

### Requirement: Check the writing and ask for one rewrite

After each answer, the system SHALL run code checks. NASA wording in the story or quiz is a must-fix problem. A glossary word the story doesn't use, and a body reading level above grade 9.5, are soft problems. If any problem is found, the system SHALL ask once more, adding the list of problems to the request. If a must-fix problem is still there, the run SHALL stop and nothing is saved. Soft problems that remain SHALL be kept as warnings.

#### Scenario: NASA wording fixed on retry

- **WHEN** the first story says "According to NASA, …" and the second doesn't
- **THEN** the second story is used, and the retry request quoted the forbidden phrase

#### Scenario: NASA wording twice

- **WHEN** both stories contain "NASA says"
- **THEN** the run stops with "still fails checks", and nothing is saved

#### Scenario: Too hard, then fixed

- **WHEN** the first body reads above grade 9.5 and the second doesn't
- **THEN** the second story is used, and the retry request mentioned the reading level

#### Scenario: Still too hard

- **WHEN** both bodies read above grade 9.5
- **THEN** the story is kept with a reading-level warning and its level recorded

#### Scenario: Unused glossary word

- **WHEN** the first story defines "Canopy" but never uses it
- **THEN** the model is asked again, and the request names "Canopy"

### Requirement: Measure reading level and NASA wording in code

Reading level SHALL be the Flesch-Kincaid grade of the text, rounded to one decimal and kept between 0 and 20, with 0 for empty text. Syllables SHALL be counted with a simple English rule. NASA wording SHALL be found by a fixed, case-insensitive list of phrases, such as "according to NASA", "NASA says" and "reviewed by NASA", across all texts checked. The hosted admin page SHALL use the same list.

#### Scenario: Reading levels

- **WHEN** very simple text, middle-school text and academic text are measured
- **THEN** they score below 3, between 3 and 9, and above 14, capped at 20

#### Scenario: Empty text

- **WHEN** the text is empty
- **THEN** the reading level is 0

#### Scenario: Syllables

- **WHEN** "cat", "water", "satellite", "ocean" and "the" are counted
- **THEN** they have 1, 2, 3, 2 and 1 syllables

#### Scenario: Forbidden wording

- **WHEN** a text says "According to NASA", "NASA says", "reviewed by NASA" or "NASA scientists say"
- **THEN** the phrase is reported

#### Scenario: Allowed wording

- **WHEN** a text says "A NASA satellite took this image" or "run by NASA and the USGS"
- **THEN** nothing is reported

#### Scenario: Same list as the hosted admin page

- **WHEN** the hosted admin page's phrase list is compared with the pipeline's
- **THEN** they are identical

#### Scenario: Glossary use with plurals

- **WHEN** a glossary term appears in the story only in its plural form
- **THEN** it counts as used

### Requirement: Fill every source detail from code

The system SHALL build the draft from the model's creative fields plus details only code provides: the source URL, title, author, date, image, image description and credit, text hash, the source text, the reading level, the writer model's name and the prompt version. The slug SHALL be made from the kid title.

#### Scenario: Draft assembled

- **WHEN** a story titled "Why Sea Ice Shrinks" is turned into a draft
- **THEN** its slug is `why-sea-ice-shrinks`, its concepts are stored as plain name and explanation pairs, and its source URL is the article's

### Requirement: Call the model through one LLM layer

All model calls SHALL go through one client, set by `LLM_MODEL` (default Claude Haiku 5.5), with a 120-second timeout and 2 automatic retries. Requests SHALL never send temperature, top-p or top-k, and SHALL turn thinking off where the model allows it. Errors SHALL be reported by type and HTTP status only. Cost SHALL be worked out from a price table, and it's unknown for models not in that table.

#### Scenario: Request sent to Claude

- **WHEN** a request with instructions and one user message is sent to Haiku
- **THEN** the instructions go in the system field, thinking is disabled, no sampling settings are sent, and the API key is in the header

#### Scenario: Conversation with tool calls

- **WHEN** a conversation has assistant text followed by tool calls, then tool results
- **THEN** the text and calls form one assistant message, each result becomes a tool message, and an error result starts with "Error:"

#### Scenario: Tools only when given

- **WHEN** a request has no tools
- **THEN** no tool fields are sent

#### Scenario: Bad tool arguments from the model

- **WHEN** a tool call's arguments are invalid JSON or not an object
- **THEN** they are kept under an `_invalid_json` key so the tool's own check refuses them, and empty arguments mean no arguments

#### Scenario: API error

- **WHEN** the provider returns an error
- **THEN** an LLM error naming only the error type and status is raised

#### Scenario: Cost

- **WHEN** a priced model reports its token usage
- **THEN** the cost is calculated from the price table, and an unpriced model's cost is unknown

### Requirement: Validate every tool call from the model

Tools SHALL declare their arguments as a schema, used both for the definition sent to the model and to check the model's arguments. Running a tool call SHALL never raise. Invalid or unknown arguments, expected failures and crashes SHALL become error results, and crash details and argument values SHALL never be sent back to the model. A plain function can be wrapped as a tool, with a `context` parameter hidden from the model.

#### Scenario: Invalid arguments

- **WHEN** a tool call is missing an argument, has the wrong type or adds an unknown one
- **THEN** the result is an error listing the problems, without the values

#### Scenario: Crash

- **WHEN** a tool raises an unexpected exception
- **THEN** the result is an error naming only the tool and exception type

#### Scenario: Invalid tool name

- **WHEN** a tool is named with spaces, dots or more than 64 characters
- **THEN** creating it fails

#### Scenario: Function tool

- **WHEN** a function with a `context` parameter is wrapped as a tool
- **THEN** its definition omits `context`, the model can't set it, and the function receives it when run
