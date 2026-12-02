# public-site Specification

## Purpose

The public site is what readers see: a static website, with no server code, that shows the published stories from the data publish writes. The home page shows the newest story large and lets readers browse earlier ones by topic and month. A story page presents each story as slides followed by a quiz with instant feedback. The site treats all story text as untrusted, credits the original article without implying NASA endorsement, and collects no personal data. How the data and images get there belongs to publish.

## Requirements

### Requirement: Show the newest story and browse earlier ones

The home page SHALL load the story index and show the newest story large, with its image, credit, topic, date, summary and a "Read the story" link. Earlier stories SHALL be listed newest first, grouped by month, 6 at a time with "Show more". Stories with an invalid slug or no title SHALL be left out. With no stories, the page SHALL say "No stories yet. Check back soon!". If the index can't be loaded, it SHALL apologise.

#### Scenario: Month groups

- **WHEN** earlier stories span two months
- **THEN** they are listed in their original order, split into one group per month, each headed by the month and its story count

#### Scenario: Show more

- **WHEN** more than 6 earlier stories match and the reader presses Show more
- **THEN** 6 more are shown, and keyboard focus moves to the first new story

### Requirement: Filter earlier stories by topic and month

Readers SHALL be able to filter earlier stories by one topic (only topics that have stories, in the fixed list's order) and by one month (only months that have stories, newest first, with counts, grouped by year when there's more than one). The filters and how many stories are shown SHALL be kept in the address (`?topic=oceans-and-coasts&month=2026-10&show=12`), leaving out defaults, so Back and shared links work. Unknown or broken values SHALL be ignored.

#### Scenario: Topic and month together

- **WHEN** the reader picks Weather and October 2026
- **THEN** only Weather stories from that month are listed

#### Scenario: Shared link

- **WHEN** a page is opened with `?topic=oceans-and-coasts&month=2026-10&show=12`
- **THEN** the Oceans and coasts topic, October 2026 and 12 stories are shown

#### Scenario: Old or edited link

- **WHEN** the address has an unknown topic, a month with no stories, or a non-numeric or negative `show`
- **THEN** those values are ignored, and a `show` between pages is rounded up to a whole page

#### Scenario: Defaults left out

- **WHEN** no filter is set and 6 stories are shown
- **THEN** the address has no query string

#### Scenario: Dates in UTC

- **WHEN** a story was published late in the evening, US time
- **THEN** its date and month come from UTC, matching the date shown elsewhere

### Requirement: Present a story as slides

A story page (`story.html?slug=<slug>`) SHALL show the story as slides, in this order: the summary with the image, one slide per body paragraph, one per big idea, the words to know, and "Ready for the quiz?" when there's a quiz. Missing or malformed parts SHALL be left out. Readers SHALL move with Back/Next, arrow keys inside the slideshow, or swipe, and SHALL be able to show every slide at once. The address SHALL remember the slide (`#slide-3`). The slides SHALL never advance on their own.

#### Scenario: Slide order

- **WHEN** a story has a summary, three paragraphs, two big ideas, glossary words and a quiz
- **THEN** the slides are intro, story ×3, idea ×2, words and quiz

#### Scenario: Missing parts

- **WHEN** a story has no big ideas, glossary or valid quiz
- **THEN** those slides are left out

#### Scenario: Slide in the address

- **WHEN** the page is opened with `#slide-3`
- **THEN** the third slide is shown, and any other or out-of-range hash shows the first

#### Scenario: Unknown story

- **WHEN** the slug is invalid, or its story file can't be loaded
- **THEN** the page says "We couldn't find that story." and links back to all stories

### Requirement: Run the quiz in the browser only

The quiz SHALL use only valid questions (a prompt, 2 to 5 non-empty options, and a correct index pointing at one of them) and show them one at a time. After an answer, it SHALL immediately show right or wrong, the correct option and the explanation. An answer can't be changed, and Next waits for an answer. The score screen SHALL show the score, a message, every answer, "Try again" and "Read the story again". Answers SHALL never be saved or sent.

#### Scenario: Broken questions

- **WHEN** questions have an empty prompt, fewer than 2 or more than 5 options, a blank option, or a correct index that is out of range or not a whole number
- **THEN** they are left out of the quiz

#### Scenario: Full quiz

- **WHEN** a reader answers three questions, getting the first and third right
- **THEN** the score screen shows 2 right, and the review lists each answer with its explanation

#### Scenario: No changing answers

- **WHEN** a reader clicks a second option after answering, or presses Next before answering
- **THEN** nothing changes

#### Scenario: Score messages

- **WHEN** the score is perfect, at least half, or lower
- **THEN** the message starts "Perfect score!", "Nice work!" or "Good try!"

### Requirement: Link to nearby stories

Below a story, the page SHALL link to the newer and older stories in the index, and up to 3 others with the same topic. If the index can't be loaded, the story SHALL still show.

#### Scenario: Neighbours

- **WHEN** a story sits in the middle of the index
- **THEN** it links to the story before and after it, and up to 3 other stories on its topic

#### Scenario: Ends of the list

- **WHEN** the story is the newest, the oldest or not in the index
- **THEN** the missing neighbour links are left out

### Requirement: Credit the source without implying endorsement

Every story SHALL link to its original article by title and publisher, say the summary and quiz were written by AI and checked by a person, and say it was "Not reviewed or endorsed by NASA". It SHALL show the image credit. Every page footer and the About page SHALL say the same, explain that a person checks every story, and offer a way for parents and teachers to report a problem.

#### Scenario: Story credit

- **WHEN** a NASA Earth Observatory story is shown
- **THEN** it says "Based on “<title>”, NASA Earth Observatory", that it was written by AI and checked by a person, and "Not reviewed or endorsed by NASA"

### Requirement: Treat story text as untrusted

The site SHALL add all story text as plain text, never as HTML. It SHALL use links and images only when they are http or https, or a local `images/` path without `..`. Slugs SHALL be checked against the same pattern as the database before a story file is requested.

#### Scenario: Unsafe URL

- **WHEN** a story's source or image URL is `javascript:` or another non-web scheme
- **THEN** no link or image is made from it

### Requirement: Collect no personal data

The site SHALL have no accounts, cookies, analytics or ads, and SHALL only load scripts, styles and data from itself. Every response SHALL carry a content security policy limited to the site itself (plus https images), no forms and no framing, along with `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff` and a permissions policy that turns off the camera, microphone, location and interest tracking.

#### Scenario: Headers

- **WHEN** any page is served
- **THEN** it carries the content security policy, no-referrer, nosniff and the permissions policy

#### Scenario: Quiz privacy

- **WHEN** a reader finishes a quiz
- **THEN** the page says the score isn't saved or sent anywhere, and no request is made
