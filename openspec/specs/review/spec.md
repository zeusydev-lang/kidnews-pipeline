# review Specification

## Purpose

Review is where a person reads each draft and decides. There are two admin pages with the same purpose: a local page that runs only on the reviewer's laptop, and a hosted page on Cloudflare Workers, behind Cloudflare Access, for reviewing from a phone. Both show everything needed to judge a draft, including the check results, and let the reviewer approve it or reject it with a reason, using the admin database login. The hosted page can also start the publish job. The status rules themselves belong to story-store, and what the publish job does belongs to publish and scheduling.

## Requirements

### Requirement: List stories by status

Both pages SHALL list stories newest first, filtered by status (draft by default), with a count for each status and for all stories. An unknown status SHALL fall back to drafts, and the home path SHALL redirect to the drafts list. Rejected stories SHALL show their reason, and an empty list SHALL say there are none.

#### Scenario: Drafts list

- **WHEN** one draft exists and the list is opened
- **THEN** it shows the draft's kid title and "Draft (1)"

#### Scenario: Counts and filter

- **WHEN** there is one draft, one rejected and one published story, and drafts are shown
- **THEN** the page shows "Draft (1)", "Rejected (1)" and "All (3)", and links only to the draft

#### Scenario: Rejected reason

- **WHEN** rejected stories are listed
- **THEN** each shows "Reason: " followed by its review notes

#### Scenario: Empty list

- **WHEN** there are no approved stories and approved is chosen
- **THEN** the page says "No approved stories."

#### Scenario: Home and unknown status

- **WHEN** the reviewer opens `/`, or asks for an unknown status
- **THEN** they are redirected to, or shown, the drafts list

### Requirement: Show everything needed to review a draft

The story page SHALL show the whole story (text, image, big ideas, glossary), the quiz with each correct option marked and explained, how it was made (topic, reading level, model, prompt version), and the source details with the original article text collapsed. Drafts SHALL get Approve and Reject forms, and other statuses their status details instead. A missing story SHALL be a 404 page.

#### Scenario: Story page

- **WHEN** a draft with a four-question quiz is opened
- **THEN** the page shows "Quiz (4 questions)", the private source text and an Approve button

#### Scenario: Not a draft

- **WHEN** an approved, rejected or published story is opened
- **THEN** it shows its status details and no Approve or Reject forms

#### Scenario: Missing story

- **WHEN** a story id that doesn't exist is opened
- **THEN** the response is a 404, and non-numeric ids and unknown paths are 404 too

### Requirement: Show the check results and NASA-wording warnings

The story page SHALL show each saved check as pass or flag, with how many passed, the grade for the reading-level check and the unsupported claims for grounding. It SHALL say so when no check results were stored. It SHALL also check the title, summary, body and quiz for NASA wording itself, and show an attribution warning when any is found.

#### Scenario: Check results

- **WHEN** a story has a passing reading level of grade 6.8 and a failing grounding check with the claim "El Nino caused the storms."
- **THEN** the page shows "Checks (1/2 passed)", "grade 6.8" and the claim

#### Scenario: No check results

- **WHEN** a story was saved without check results
- **THEN** the page says "No check results stored"

#### Scenario: NASA wording

- **WHEN** the summary says "According to NASA, ice is melting."
- **THEN** the page shows an attribution warning

### Requirement: Approve a draft

Approving SHALL move a draft to approved and return to the drafts list with a confirmation. The hosted page's confirmation SHALL say the story goes live on the next daily run. Approving a story that isn't a draft, or one missing required content, SHALL return to the story page with the reason. A missing story SHALL be a 404.

#### Scenario: Approve

- **WHEN** the reviewer approves a draft
- **THEN** it becomes approved, and the response redirects to the drafts list with a message

#### Scenario: Approve twice

- **WHEN** the reviewer approves a story that is already approved
- **THEN** the story page shows "it is approved"

#### Scenario: Missing content

- **WHEN** the database refuses the approval because content is missing
- **THEN** the story page explains that content needed to approve is missing

### Requirement: Reject a draft with a reason

Rejecting SHALL require a non-empty reason, trimmed, and move the draft to rejected with that reason. Without a reason, the story page SHALL say "Please write a reason before rejecting." and nothing changes. On the hosted page, the reviewer SHALL first confirm on a separate page, which isn't offered for a story that isn't a draft, and a reason over 2,000 characters SHALL be refused. The local page rejects immediately.

#### Scenario: Reject locally

- **WHEN** the reviewer rejects a draft on the local page with "Quiz Q3 not in story"
- **THEN** the story is rejected with that reason

#### Scenario: No reason

- **WHEN** the reviewer rejects with an empty reason
- **THEN** the page asks for a reason and the story stays a draft

#### Scenario: Hosted confirmation

- **WHEN** the reviewer rejects on the hosted page without confirming
- **THEN** a confirmation page is shown and nothing changes. After confirming, the story is rejected with the trimmed reason

#### Scenario: Confirm a non-draft

- **WHEN** a reject is submitted on the hosted page for a story that isn't a draft
- **THEN** the story page explains that it can't be rejected, and no confirmation is offered

#### Scenario: Very long reason

- **WHEN** the hosted page gets a reason over 2,000 characters
- **THEN** the story page explains the limit and nothing changes

### Requirement: Never let AI text become page markup

Both pages SHALL escape every value taken from a story, check result or query string, and SHALL only make links from http or https URLs.

#### Scenario: Script in a title

- **WHEN** a kid title is `<script>alert(1)</script>`
- **THEN** the page shows it as `&lt;script&gt;` text, not a script

#### Scenario: Messages from the address

- **WHEN** `msg` or `error` in the query string contains HTML
- **THEN** it is shown escaped

#### Scenario: Unsafe link

- **WHEN** a URL to link isn't http or https
- **THEN** it isn't used as a link

### Requirement: Keep the local page on the laptop

The local page SHALL listen only on 127.0.0.1, port 8001, and answer only requests addressed to `127.0.0.1` or `localhost`. Every form SHALL carry a secret token that changes each time the server starts, and a form without the current token SHALL be refused. The page SHALL show which database (dev, test, production or unknown) the admin login points at.

#### Scenario: Other host name

- **WHEN** a request arrives addressed to another host name
- **THEN** it is refused with status 400

#### Scenario: Missing or old token

- **WHEN** an approve form is posted with no token or a wrong one
- **THEN** the response is 403 and the story stays a draft

### Requirement: Check Cloudflare Access on every hosted request

Before doing anything else, the hosted page SHALL check the Cloudflare Access token on every request: an RS256 signature from the team's keys, the team domain as issuer, this application's audience, not expired, and an email equal to the one allowed email (ignoring case). Anything else SHALL get "Forbidden." with status 403, without touching the database.

#### Scenario: Valid token

- **WHEN** a request carries a valid token for the allowed email, even with different letter case or a trailing slash on the team domain
- **THEN** the page is served

#### Scenario: Invalid tokens

- **WHEN** the token is missing, garbage, signed by another key, unsigned, for another audience or team, expired, or for another email
- **THEN** the response is 403 "Forbidden." and the database is never used

### Requirement: Accept changes only from the hosted page's own forms

The hosted page SHALL change data only on POST, and only when the request comes from its own pages: the `Origin` header matches, or it is missing or "null" and `Sec-Fetch-Site` is same-origin. Pages SHALL use a same-origin referrer policy so browsers send the origin. GET requests SHALL only read. Other methods SHALL get 405, unknown paths 404, forms over 16 KB 413, and database errors 500 without details.

#### Scenario: Another site's form

- **WHEN** a form is posted from another origin, with a valid Access token
- **THEN** the response is 403 "Forbidden: wrong origin." and nothing changes

#### Scenario: Reads only

- **WHEN** any page is fetched with GET
- **THEN** only read queries are run

#### Scenario: Database error

- **WHEN** a database query fails
- **THEN** the response is 500 "Something went wrong talking to the database. Try again." with no error details

#### Scenario: Huge form

- **WHEN** an action form is larger than 16 KB
- **THEN** the response is 413

### Requirement: Send security headers on every hosted response

Every hosted response SHALL carry `Cache-Control: no-store`, a content security policy that allows no scripts, inline styles only, https images and same-site forms, and forbids framing, as well as `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` and `X-Frame-Options: DENY`. The header SHALL show a red "PRODUCTION DATABASE" banner only when the page is set to production, and "database: unknown" when no label is set.

#### Scenario: Headers everywhere

- **WHEN** any response is returned, including 403 and 404
- **THEN** it carries the security headers

#### Scenario: Production banner

- **WHEN** the page's database label is production
- **THEN** a red PRODUCTION DATABASE banner is shown, and it is absent for other labels

### Requirement: Publish now from the hosted page

When approved stories are waiting, the hosted list SHALL say how many. If a GitHub token is set and the page uses the production database, it SHALL offer "Publish now", which asks GitHub to run the daily workflow on `main` with task `publish`, and report that the job started or GitHub's refusal. Otherwise it SHALL say the stories go live on the next daily run. A publish request SHALL be refused when the page isn't on production, or when no token is set.

#### Scenario: Start the publish job

- **WHEN** the reviewer presses Publish now on production with a token set
- **THEN** GitHub is asked to run `daily.yml` on `main` with task `publish`, and the list says the job started

#### Scenario: GitHub refuses

- **WHEN** GitHub answers with anything but 204
- **THEN** the list shows an error with the HTTP status, mentioning that the token may have expired on 401

#### Scenario: Not on production

- **WHEN** the page uses a test database and Publish now is posted
- **THEN** it is refused with an explanation, and the button isn't shown on that page

#### Scenario: Not set up

- **WHEN** no GitHub token is set
- **THEN** the button is hidden, the waiting stories are said to go live on the next daily run, and a posted publish explains it isn't set up without calling GitHub

#### Scenario: Nothing waiting

- **WHEN** no approved stories are waiting
- **THEN** no publish card is shown

#### Scenario: Publish needs Access, origin and POST

- **WHEN** a publish request comes from another site, without Access, or by GET
- **THEN** nothing is started
