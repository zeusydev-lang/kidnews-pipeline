# KidNews Earth: operations guide

A daily pipeline that turns one NASA Earth Observatory article into a
middle-school story (summary, concepts, glossary) and a quiz. Stories are
stored in Postgres, approved by a human, and published as a static website.

## Project layout

| Folder        | Purpose                                      |
|---------------|----------------------------------------------|
| `agent/`      | Pipeline steps: ingest, summarize, quiz, checks |
| `core/`       | Business layer: settings, database connections, validation, story functions |
| `publish/`    | Publish script: approved stories to `web/data/` |
| `web/`        | Site templates and output                    |
| `migrations/` | SQL schema files, migration runner, login setup |
| `admin/`      | Local admin page for approving and rejecting drafts |
| `admin-worker/` | Hosted admin page (Cloudflare Worker behind Access) for approving from a phone |
| `scheduler/`  | Cloudflare cron Worker that starts the daily run |
| `scripts/`    | Helpers, e.g. sample drafts for dev |
| `tests/`      | Validation, business layer and permission tests |

## Setup

1. Install [uv](https://docs.astral.sh/uv/).
2. Install dependencies:
   ```
   uv sync
   ```
3. Copy `.env.example` to `.env` and set `DATABASE_URL` to the `dev` branch
   owner connection string (see below).
4. Create the tables and the limited logins on `dev`:
   ```
   uv run python migrations/migrate.py
   uv run python migrations/logins.py --env-file .env
   ```

## Database (Neon Postgres)

The Neon project has three branches, each with its own env file.
None of these files is committed to git.

| Neon branch  | Use                       | Env file |
|--------------|---------------------------|----------|
| `dev`        | Building and trying things | `.env` |
| `test`       | Automated tests (wiped on every test) | `.env.test` |
| `production` | The live site             | `.env.production` (local), GitHub Secrets (CI) |

Each env file starts with one line, the branch's **owner** connection string.
In Neon: **Connect** → choose the branch, database `neondb`, role
`neondb_owner`, pooling **off** (host without `-pooler`):

```
DATABASE_URL="postgresql://neondb_owner:...@ep-.../neondb?sslmode=require"
```

`logins.py` then adds the three limited logins to the same file.

### Tables

- `publishers`: where articles come from, with license notes. Seeded with NASA Earth Observatory.
- `stories`: one row per source article plus its AI-written story. Unique on `(publisher_id, source_url)` and on `slug`. `source_text` and `review_notes` are private and never published.
- `quizzes`: one quiz per story; 4 to 5 questions stored as a JSON array.

### Story status rules (enforced in the database)

```
draft ──► approved ──► published
  │
  └────► rejected   (review_notes reason required)
```

- New stories always start as `draft`. Any other change is refused.
- `approved` and `published` need `kid_title`, `summary`, `body` and `slug`.
- `approved_at` and `published_at` are set automatically by a trigger.

### Topics (enforced in the database)

Every story has one of 7 fixed topics, so the website can filter by topic:
Weather, Water, Oceans and coasts, Ice and snow, Land and plants, Air and
climate, Earth from space. The list lives in `core/topics.py`; the agent's
output schema and prompt pick from it, and `migrations/006_fixed_topics.sql`
maps older free-text topics onto it and adds a check constraint.

To change the list, edit `core/topics.py`, the prompt (`agent/prompts.py`) and
the constraint in a new migration together. `tests/test_topics.py` fails if
they disagree.

### Database logins

Each part of the pipeline uses its own login with only the rights it needs.

| Login | Used by | Can | Cannot |
|---|---|---|---|
| `neondb_owner` | Migration runner only | Everything | Never used by the agent, admin page or GitHub |
| `kidnews_agent` | Agent | Read publishers; insert draft stories and quizzes | Set status, update, delete, read `source_text` back |
| `kidnews_admin` | Local and hosted admin pages | Read everything; change `status` and `review_notes` | Insert, delete, edit story text |
| `kidnews_publish` | Publish script | Read the `public_stories` view; call `mark_published(id)` | Read `source_text` or `review_notes`; update stories directly |

The roles and permissions are created by `003_roles.sql` without passwords.
`logins.py` turns on login with random passwords and writes
`AGENT_DATABASE_URL`, `ADMIN_DATABASE_URL` and `PUBLISH_DATABASE_URL` into the
env file you name. Passwords are never printed. Running it again rotates all three.
After rotating production, update the copies held elsewhere: the GitHub
secrets `AGENT_DATABASE_URL` and `PUBLISH_DATABASE_URL`, and the hosted admin
page's `ADMIN_DATABASE_URL` (see [Hosted admin page](#hosted-admin-page-admin-worker)).

### Running migrations

The runner applies every `.sql` file in `migrations/` in name order
(`001_`, `002_`, ...). Each file runs in its own transaction, so a failed
file makes no changes. It prints the target host before applying anything.

| Branch | Commands |
|---|---|
| `dev` | `uv run python migrations/migrate.py`<br>`uv run python migrations/logins.py --env-file .env` |
| `test` | `uv run --env-file .env.test python migrations/migrate.py`<br>`uv run python migrations/logins.py --env-file .env.test` |
| `production` | `uv run --env-file .env.production python migrations/migrate.py`<br>`uv run python migrations/logins.py --env-file .env.production` |

`logins.py` is only needed once per branch (or to rotate passwords).
On `production`, check that the printed `Target:` host matches the
`production` host in Neon.

### Adding a migration

1. Create the next numbered file, for example `migrations/004_add_something.sql`.
2. Make it safe to run again: use `create table if not exists`,
   `add column if not exists`, `drop constraint if exists` before re-adding,
   and `on conflict do nothing`.
3. Run it on `dev`, then `test`, and run the tests.
4. Run it on `production` when going live.

## Business layer (`core/`)

All reads and writes go through `core/stories.py`. Each function uses the
least-privileged login for its job.

| Function | Login | What it does |
|---|---|---|
| `find_existing(publisher_id, source_url)` | agent | Story id if the article is already stored (check before calling Claude) |
| `save_draft(draft)` | agent | Saves story and quiz together as a draft. Raises `DuplicateStory` or `SlugTaken` |
| `list_stories(status=None)` | admin | Stories for the admin page, newest first |
| `get_story(id)` | admin | Full story with publisher name and quiz |
| `approve(id)` | admin | draft → approved |
| `reject(id, reason)` | admin | draft → rejected, reason required |
| `get_publishable()` | publish | Approved stories, public fields only |
| `get_published()` | publish | Live stories, for rebuilding the site index |
| `mark_published(id)` | publish | approved → published |

Invalid changes raise `InvalidStatusChange`; unknown ids raise `StoryNotFound`.
Story and quiz shapes are checked by `core/models.py` (`StoryDraft`, `Quiz`).

## Tests

```
uv run pytest
```

- `tests/test_models.py`: story and quiz validation. No database needed.
- `tests/test_stories.py`: the business layer, end to end.
- `tests/test_permissions.py`: each login is refused anything outside its job,
  and the status rules hold even for the owner.
- `tests/web/`: the website's JavaScript logic, run with Node (no browser):
  `node --test "tests/web/*.test.mjs"`.

Database tests run only against the Neon `test` branch (`.env.test`) and wipe
the story tables before each test. If `.env.test` is missing they are skipped;
if it points at the same database as `.env` or `.env.production`, the run stops.

## Website (`web/`)

Plain HTML, CSS and JavaScript. No build step, no frameworks, and nothing
loaded from other sites (no fonts, scripts or trackers).

| File | Purpose |
|---|---|
| `index.html` + `js/index.js` | Home page: today's story large, then earlier stories filtered by topic and month, grouped by month, 6 at a time. Filters live in the URL (`?topic=weather&month=2026-11&show=12`) |
| `js/home.js` | The home page's logic with no DOM (filters, month groups, dates, URL state), tested by `tests/web/home.test.mjs` |
| `story.html` + `js/story.js` | One story (`story.html?slug=...`) as slides: summary with the image, one slide per body paragraph, one per big idea, words to know, then "Ready for the quiz?". Back / Next, progress bar, arrow keys inside the slideshow, swipe, and **Show all** (one page; printing always shows everything). The slide is kept in the URL (`#slide-3`). The credit line sits under the slides, so it's visible on every slide. Below: the quiz, the full source credit, and newer / older / same-topic stories |
| `js/quiz.js` | The quiz's logic with no DOM, tested by `tests/web/quiz.test.mjs`. The quiz shows one question at a time with instant feedback and the explanation, then a score screen with Try again, Read the story again and a review of every answer. Printing shows all questions. Nothing is saved or sent |
| `js/story-slides.js` | The story page's logic with no DOM (which slides, the `#slide-N` hash, newer / older / related stories), tested by `tests/web/story-slides.test.mjs` |
| `about.html` | How stories are made, privacy statement |
| `css/style.css` | Phone-first layout, light and dark mode |
| `_headers` | Cloudflare Pages security headers (Content-Security-Policy, no referrer) |

Story text is AI-written, so the pages treat it as untrusted: text is added
with `textContent` (never `innerHTML`), slugs are checked before loading, and
only `http(s)` or local `images/` URLs are used for links and images.

Preview locally with dev data:

```
uv run python -m publish.build
uv run python -m http.server 8000 --bind 127.0.0.1 -d web
```

Then open http://127.0.0.1:8000.

### Data files (written by the publish script)

`web/data/` and `web/images/stories/` are generated and **never committed**
(they're in `.gitignore`). Locally they hold dev data for previewing; the live
site gets production data built fresh by `publish.deploy`.

`data/index.json`:

```json
{
  "generated_at": "2026-11-11T12:00:00Z",
  "topics": ["Weather", "Water", "..."],
  "stories": [
    { "slug": "...", "kid_title": "...", "summary": "...", "topic": "...",
      "image_url": "...", "image_credit": "...", "published_at": "..." }
  ]
}
```

`data/stories/<slug>.json` holds the public fields from the `public_stories`
view: `slug`, `kid_title`, `summary`, `body` (paragraphs separated by blank
lines), `concepts` (`[{name, explanation}]`), `glossary` (`[{term, definition}]`),
`topic`, `reading_level`, `grade_band`, `image_url`, `image_credit`,
`source_title`, `source_url`, `source_author`, `source_published_on`,
`publisher_name`, `published_at`, and `questions`
(`[{prompt, options, correct_index, explanation}]`).

## Admin page (`admin/`)

A local web page for reviewing drafts. It runs only on your laptop
(`127.0.0.1`) and uses the `kidnews_admin` login.

```
uv run python -m admin                                 # dev database
uv run --env-file .env.production python -m admin      # production (red banner)
```

Then open http://127.0.0.1:8001. Each draft shows the summary, story, big
ideas, words to know, the quiz with correct answers marked, the source link,
the original text and a review checklist. Approve, or reject with a reason.
A warning appears if the text contains wording like "according to NASA".

Protections: it only answers requests for `127.0.0.1`/`localhost`, every form
has a secret token (so other websites can't approve stories through your
browser), and all story text is escaped.

It stays as the fallback when the hosted page below is down or locked.

## Hosted admin page (`admin-worker/`)

The same review pages as a Cloudflare Worker (`kidnews-admin`), so drafts can
be approved from a phone with nothing running locally:
https://kidnews-admin.delphi-rag.workers.dev

- **List:** status tabs with counts, and a **Publish now** button when approved stories are waiting.
- **Story:** the same full view as the local page.
- **Approve** changes a draft to approved. **Reject** needs a reason and a second confirm step.

It is TypeScript with no client-side scripts. The `kidnews_admin` login is
reached through `@neondatabase/serverless` over HTTPS.

### Two locks

1. **Cloudflare Access** in front of the Worker: Worker → **Access** tab,
   scope **All traffic**, policy **Cloudflare account members** (Allow). The
   per-Worker dialog has no single-email option. The Access app is listed in
   Zero Trust as "kidnews-admin - Cloudflare Workers".
2. **The Worker checks the Access token itself** (`src/access.ts`) on every
   request: signature against the team's keys, issuer (`TEAM_DOMAIN`),
   audience (`POLICY_AUD`), expiry, and that the email is `ALLOWED_EMAIL`.
   Anything else, or any setting left empty, gets 403. The database is only
   opened after this check.

Changes happen only on POST, and only from the Worker's own pages: the
`Origin` header must be the Worker's address, or, when a browser sends
`Origin: null`, `Sec-Fetch-Site` must be `same-origin` (so other websites
can't submit forms with your Access session). Pages use
`Referrer-Policy: same-origin`; `no-referrer` makes browsers send
`Origin: null` on every form post.
Every response has `Cache-Control: no-store` and a CSP with no scripts. All
story text is escaped, and only http(s) links are kept.

### Settings

| Name | Where | What |
|---|---|---|
| `TEAM_DOMAIN` | `wrangler.toml` | `https://kids-news-earth-team.cloudflareaccess.com`. **Renaming the Zero Trust team changes it**: update it, or every sign-in gets 403. |
| `POLICY_AUD` | `wrangler.toml` | The Access app's "Application Audience (AUD) Tag" |
| `REPO`, `WORKFLOW`, `REF` | `wrangler.toml` | The workflow **Publish now** starts |
| `ALLOWED_EMAIL` | secret | The one email allowed in |
| `ADMIN_DATABASE_URL` | secret | The `kidnews_admin` login (dev or production) |
| `DATABASE_LABEL` | secret | `dev`, `test` or `production`; shown in the header, red banner for production |
| `GITHUB_TOKEN` | secret | For **Publish now**: fine-grained, only this repo, **Actions: Read and write**. The button only shows when this is set and `DATABASE_LABEL` is `production` (the publish job always publishes production). |

The owner, agent and publish logins are never in Cloudflare. GitHub never holds
the admin login.

### Deploy and secrets

From `admin-worker/` (PowerShell):

```powershell
npx wrangler secret put ALLOWED_EMAIL       # type the email
npx wrangler secret put DATABASE_LABEL      # production
npx wrangler secret put GITHUB_TOKEN        # paste the token
# Copies the admin URL from the env file without showing it:
((Get-Content ..\.env.production | Select-String '^ADMIN_DATABASE_URL=').Line -replace '^ADMIN_DATABASE_URL=','' -replace '^["'']|["'']$','') | npx wrangler secret put ADMIN_DATABASE_URL
npm run deploy
npx wrangler secret list                    # names only, never values
```

Use `..\.env` and `DATABASE_LABEL=dev` to try changes on the dev database
first. The test branch is reset by `pytest`, so it isn't useful for trying
pages by hand.

**Rotating:**

- **Admin password:** run `migrations/logins.py`, then put the new `ADMIN_DATABASE_URL` and redeploy.
- **GitHub token:** create a new one, put it, then delete the old one on GitHub. The page says "HTTP 401. The token may have expired." when it lapses.
- **Shutting it off quickly:** remove the policy on the Access tab (or empty `POLICY_AUD`) and redeploy. Every request then gets 403.

**Checks after a deploy:**

- `curl -i https://kidnews-admin.delphi-rag.workers.dev/stories` gets a 302 to the `kids-news-earth-team` sign-in page.
- Signing in shows the list with the right database label.
- Logs: `npx wrangler tail kidnews-admin`. Errors log only the error name.

## Publish script (`publish/`)

```
uv run python -m publish.build
```

1. Marks every approved story as published (`kidnews_publish` login).
2. Reads all published stories from the `public_stories` view.
3. Downloads each story image into `web/images/stories/` so visitors never
   load images from other sites. If a download fails, the story has no image.
4. Rebuilds `web/data/` from scratch with public fields only.

`--out dist` builds a complete site (static files plus data) in another folder
instead. It only ever wipes folders it created itself.

## Deploy (Cloudflare Pages, direct upload)

Published data is never committed to git. Deploying publishes approved
stories from **production**, builds the full site in `dist/`, and uploads it
with Wrangler. It refuses to run unless the publish login points at production.

One-time setup:

1. Set up the production database:
   ```
   uv run --env-file .env.production python migrations/migrate.py
   uv run python migrations/logins.py --env-file .env.production
   ```
2. Create a free Cloudflare account, then log in and create the Pages project:
   ```
   npx wrangler@4.155.0 login
   npx wrangler@4.155.0 pages project create kidnews-earth --production-branch main
   ```
   (Use another project name if that one is taken, and set
   `CLOUDFLARE_PAGES_PROJECT` to it.)

Deploy:

```
uv run --env-file .env.production python -m publish.deploy               # publish + upload
uv run --env-file .env.production python -m publish.deploy --build-only  # build dist/ only
```

The site is served at `https://<project>.pages.dev`.

Running it again is safe; it always rebuilds the full published set.

## Sample drafts for dev (`scripts/`)

Until the agent exists, add four sample drafts to the dev database:

```
uv run python -m scripts.seed_dev
```

It uses `save_draft` with the agent login, skips stories already there, and
refuses to run against production.

## Agent (`agent/`)

Makes one draft story a day from NASA Earth Observatory.

```
uv run python -m agent.run --dry-run   # fetch, write, check, print; save nothing
uv run python -m agent.run             # same, then save a draft (dev database)
```

1. **Fetch** (`nasa_eo.py`): the Image of the Day feed at
   `science.nasa.gov/feed/earth-observatory/image-of-the-day` (Earth
   Observatory moved there in December 2025). The feed includes each article's
   HTML; the fetcher keeps the story paragraphs, the NASA-hosted main image and
   its description, and the credit line. Images credited to someone else
   (©, copyright, "courtesy of" a non-NASA source) are dropped.
2. **Pick** the newest article not already stored (no model call for repeats).
3. **Write** the story (`StoryOutput`) and then the quiz (`Quiz`) with Claude
   through the `final_answer` tool (`structured.py`, prompts in `prompts.py`).
   The article goes in as untrusted source material inside `<article>` tags.
4. **Check** (`core/checks.py`): wording like "according to NASA" gets one
   retry, then the run stops without saving. A reading level above grade 9.5
   gets one retry, then is saved with a warning for the reviewer.
5. **Save** with `save_draft` (agent login). A person approves on the admin page.

The run stops if its model spend passes `DAILY_SPEND_CAP_USD` (default $0.25).
`LLM_MODEL` picks the model (default `anthropic/claude-haiku-5-5`).

## Automation (GitHub Actions)

| Workflow | When | What |
|---|---|---|
| `daily.yml` (Daily story) | Every day at 12:17 UTC, or **Run workflow** in the Actions tab | `publish` job: publishes approved stories and deploys the site. `draft` job: drafts the newest article. |
| `ci.yml` (CI) | Every push to `main` and every pull request | Ruff lint and format check, then the tests (database tests are skipped in CI). |

Each daily job gets only the secrets it needs:

| Job | Secrets |
|---|---|
| `publish` | `PUBLISH_DATABASE_URL`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` |
| `draft` | `AGENT_DATABASE_URL`, `ANTHROPIC_API_KEY` |

The owner and admin logins are never stored in GitHub. You approve drafts on
the [hosted admin page](#hosted-admin-page-admin-worker), or on your laptop:

```
uv run --env-file .env.production python -m admin
```

A day in production: the 12:17 UTC run publishes whatever you approved since
the last run and drafts a new story; you review it on the admin page; the next
run publishes it. To publish right away, press **Publish now** on the hosted
page, or run the workflow by hand with `task: publish`.

Scheduled runs only happen from `main`. Actions are pinned to exact commits.


### Daily trigger (Cloudflare cron Worker)

GitHub never fired the scheduled run on 2026-11-15 or 2026-11-16 (no
incident reported; GitHub's schedules are best-effort and may be delayed or
dropped). So a small Cloudflare Worker, `scheduler/` (`kidnews-scheduler`),
starts the workflow instead: its Cron Trigger runs at **12:17 UTC** and calls
GitHub's "run workflow" API for `daily.yml` with `task=both`. It has no public
URL. The `schedule:` in `daily.yml` stays as a backup; if both fire, the
`daily-story` concurrency group runs them one after the other, and the second
does nothing new (publish finds nothing new to publish; the draft step skips an
article that's already stored, before any Claude call).

One-time setup:

1. GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate:
   repository access **only `zeusydev-lang/kidnews-pipeline`**, permission
   **Actions: Read and write**, an expiry you'll remember to renew.
2. From `scheduler/`: `npx wrangler secret put GITHUB_TOKEN` (paste the token),
   then `npx wrangler deploy`.

Check it: `npx wrangler tail kidnews-scheduler` around 12:17 UTC shows
"Queued daily.yml ..." or an error with the HTTP status; the Actions tab shows a
`workflow_dispatch` run. When the token expires, the Worker logs HTTP 401:
create a new token and repeat `wrangler secret put`.

## Evals

Every daily draft is checked before it reaches the reviewer, and every result
is stored in `eval_runs` (setup file 005).

| Check | How | If it fails |
|---|---|---|
| `reading_level` | Flesch-Kincaid grade, computed in code (5 to 9.5 allowed) | Flagged |
| `attribution` | No "according to NASA"-style wording, in code | Story is retried, then stopped |
| `glossary_used` | Every glossary word appears in the story, in code | Flagged |
| `grounding` | Judge lists every factual claim and checks it against the NASA article | Flagged, with the unsupported claims |
| `quiz_answerable` | Judge checks each marked answer is right and the only right one | Flagged |
| `safety` | Judge: suitable for ages 11 to 14 | **Story is not saved** |
| `tone` | Judge: calm, not scary or gloomy | Flagged |

The judge (`agent/judge.py`) is one structured call per story to
**Claude Sonnet 5.5** (`JUDGE_MODEL`), about $0.025 per story. The writer stays
on Haiku 5.5. Flags show on the admin page; you decide.

If the judge call itself fails (an API error, or no valid answer after two
tries), there is no safety check, so the run stops and **nothing is saved**,
the same as an unsafe verdict. The failed "Daily story" run in GitHub Actions
names the judge's error, and the next run tries the same article again.

**Choosing the judge model** (`scripts/judge_eval.py`): both models were run
on three drafts already reviewed by hand. Haiku 5.5 matched the approve/reject
decision on 3/3 but gave the right reason on only one; it missed the
unsupported El Niño claim in draft 19. Sonnet 5.5 found the real problem in
every draft (2/3 on decisions, its one disagreement a strict but defensible
nitpick). Since grounding problems are flagged rather than blocked, a precise
judge matters more than a lenient one. Three stories is a small sample; the
report below keeps measuring.

```
uv run python -m scripts.judge_eval --ids 17 18 19   # compare judge models (writes nothing)
uv run python -m scripts.eval_report                  # pass rates + judge vs your reviews
uv run --env-file .env.production python -m scripts.eval_report
```

### Measuring prompt changes

`scripts/prompt_eval.py` runs the full write-check-judge flow (saving no
stories) on a fixed snapshot of NASA articles in `evals/articles.json`, and
saves a summary per prompt version in `evals/results/`.

```
uv run python -m scripts.prompt_eval --snapshot 5   # fix the article set (once)
uv run python -m scripts.prompt_eval                # measure the current prompts
uv run python -m scripts.prompt_eval --compare      # table across versions
```

v3 → v4 on the same 5 articles (judge: Sonnet 5.5):

| Check | v3 | v4 |
|---|---|---|
| glossary_used | 3/5 | 5/5 |
| grounding (stories with zero unsupported claims) | 2/5 | 2/5 |
| **unsupported claims (total)** | **7** | **3** |
| all other checks | 5/5 | 5/5 |
| cost | $0.16 | $0.15 |

v4 removed the "scientists use/learn/understand…" filler, numbers the model
worked out itself, and facts credited to the wrong source. What remains is
added background knowledge (a correct definition or description that isn't in
the article). One run on five articles is a small, noisy sample, so the daily
eval results keep measuring.
