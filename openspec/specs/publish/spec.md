# publish Specification

## Purpose

Publish turns the stories a person has approved into the public website. It marks approved stories as published, rebuilds the site's data from every published story, copies story images onto the site so visitors never load anything from other servers, and uploads the finished static site to Cloudflare Pages. It only ever sees public fields, and it never decides what is approved: that is the reviewer's job, and the status rules themselves belong to the story-store capability.

## Requirements

### Requirement: Mark approved stories as published

At the start of every publish, the system SHALL mark each approved story as published, oldest approval first, using the publish database login. Drafts and rejected stories SHALL never be published.

#### Scenario: Approved story goes live

- **WHEN** one story is approved, one is still a draft and one is rejected, and publish runs
- **THEN** only the approved story becomes published, and it gets a published time

#### Scenario: Nothing approved

- **WHEN** no story is approved
- **THEN** no status changes, and the site is still rebuilt from the stories already published

#### Scenario: Marking a story that isn't approved

- **WHEN** marking a story published is attempted for a story that is already published or was never approved
- **THEN** it fails with an invalid status change, and the story is unchanged

### Requirement: Rebuild the site data from all published stories

The system SHALL rebuild the site data from scratch on every run, from every published story, not only the newly published ones. It SHALL write one file per story (`data/stories/<slug>.json`) and an index (`data/index.json`). The index SHALL contain the stories newest published first, the fixed list of topics for the home page's topic filter, and the time it was generated. Running publish again with no new approvals SHALL produce the same set of stories.

#### Scenario: Index and story files

- **WHEN** one story is published and publish runs
- **THEN** the index lists exactly that story, the index's topics equal the fixed topic list, and exactly one story file exists, named after its slug

#### Scenario: Old files removed

- **WHEN** the data folder contains a leftover story file that doesn't belong to any published story
- **THEN** that file no longer exists after the rebuild

#### Scenario: Running twice

- **WHEN** publish runs twice in a row with nothing newly approved
- **THEN** the second run writes the same number of stories as the first

#### Scenario: Newest first

- **WHEN** several stories are published at different times
- **THEN** the index lists them by published time, newest first

### Requirement: Only public fields reach the site

The system SHALL write only the fields on a fixed public list: title, summary, body, concepts, glossary, topic, reading level, grade band, image and credit, source title, link, author and date, publisher name, published time and quiz questions. The index SHALL carry a smaller subset for the story list. If a private field (source text, review notes or text hash) ever appears in the data publish receives, the system SHALL fail loudly rather than write it.

#### Scenario: Story file has exactly the public fields

- **WHEN** a published story is written
- **THEN** its file contains exactly the public fields, including all of its quiz questions and the publisher name "NASA Earth Observatory"

#### Scenario: No private text anywhere

- **WHEN** a published story has source text and other private data in the database
- **THEN** no file in the site data contains the source text, review notes, text hash or prompt version

#### Scenario: Private field received

- **WHEN** a row given to publish contains `source_text`
- **THEN** publish raises an error naming the private field and writes nothing for it

### Requirement: Skip stories with an unusable slug

The system SHALL skip, with a warning, any published story whose slug is empty or isn't lowercase letters and digits separated by single hyphens, so it can never write outside the stories folder.

#### Scenario: Bad slug

- **WHEN** a published story's slug is empty or contains characters such as `/` or spaces
- **THEN** no file is written for it, it is left out of the index, and the other stories are still written

### Requirement: Serve story images from the site itself

The system SHALL never link to an image on another server. For each story with an image, it SHALL download the image into `images/stories/<slug>.<ext>` and point the story at that local copy. An image already downloaded on an earlier run into the same output folder SHALL be reused instead of downloaded again. When image downloads are turned off, stories SHALL have no image.

#### Scenario: Image saved locally

- **WHEN** a story's image downloads as a JPEG
- **THEN** it is saved as `images/stories/<slug>.jpg` and the story's image points to that path

#### Scenario: Image downloads turned off

- **WHEN** publish runs with image downloads off and a story has an image URL
- **THEN** the story is written with no image URL

#### Scenario: Image from an earlier run

- **WHEN** the output folder already holds an image for a story's slug from a previous run
- **THEN** that file is reused and nothing is downloaded

### Requirement: Drop unsafe or unusable images without stopping

The system SHALL only download images over HTTPS, only accept JPEG, PNG, WebP or GIF responses, and only up to 8 MB. URLs with non-ASCII characters SHALL be percent-encoded before the request, keeping existing escapes and query strings. Any image failure SHALL leave that story without an image rather than stop the publish.

#### Scenario: Plain HTTP image

- **WHEN** a story's image URL uses `http://`
- **THEN** it is not downloaded and the story has no image

#### Scenario: Not an image

- **WHEN** the image URL returns HTML, SVG or an unknown binary type
- **THEN** the story has no image

#### Scenario: Image too large

- **WHEN** the image is larger than 8 MB
- **THEN** the story has no image

#### Scenario: Network failure

- **WHEN** the image download fails or times out
- **THEN** the story has no image and the other stories are still published

#### Scenario: Non-ASCII image path

- **WHEN** a NASA image path contains a curly apostrophe, as in `Scotland’s_Flow_Country.jpg`
- **THEN** the request is sent to the percent-encoded ASCII URL and the image is saved

#### Scenario: Existing escapes kept

- **WHEN** an image URL already contains `%20` and a query string such as `?w=800&h=600`
- **THEN** the URL is sent unchanged

#### Scenario: URL that still can't be encoded

- **WHEN** the image request fails with an encoding error
- **THEN** the story has no image instead of the publish failing

### Requirement: Swap in new site data only when it is complete

The system SHALL write the new data and images to a temporary folder first, and SHALL replace the old `data/` and `images/stories/` folders only after everything has been written.

#### Scenario: Complete rebuild

- **WHEN** every story and the index have been written to the temporary folder
- **THEN** the old data and story images are replaced by the new ones

### Requirement: Build a clean, deployable site folder

When publishing to a folder other than the source `web/` folder, the system SHALL first make a fresh copy of the site's static files there, without any data or story images from `web/`, and mark the folder as built by publish. It SHALL refuse to wipe a non-empty folder it didn't make, except the project's own `dist/` folder.

#### Scenario: Fresh site copy

- **WHEN** the site is built into an empty folder
- **THEN** it contains the pages, `_headers`, stylesheet and scripts, has no `data/` from the source, and carries the publish marker file

#### Scenario: Rebuilding its own folder

- **WHEN** the site is built again into a folder it built before
- **THEN** files left over from the previous build are gone

#### Scenario: Someone else's folder

- **WHEN** the target folder is not empty and has no publish marker
- **THEN** publish stops without deleting anything in it

### Requirement: Deploy only against the production database

The deploy command SHALL refuse to run unless the publish login points at the production database: locally, the publish login's host must match the host in `.env.production`. When running in GitHub Actions, which only holds production secrets, the check SHALL be skipped.

#### Scenario: Local deploy against production

- **WHEN** deploy runs locally with `.env.production` loaded
- **THEN** the hosts match and deploy continues

#### Scenario: Local deploy against another database

- **WHEN** deploy runs locally and the publish login points at a different host, or `.env.production` is missing
- **THEN** deploy stops with "Refusing to deploy: the publish login doesn't point at production." before changing anything

#### Scenario: GitHub Actions

- **WHEN** deploy runs in GitHub Actions
- **THEN** the production check is skipped

### Requirement: Upload the site to Cloudflare Pages

After building the site into `dist/`, the deploy command SHALL remove the publish marker file and upload the folder with a pinned version of wrangler to the Cloudflare Pages project named by `CLOUDFLARE_PAGES_PROJECT` (default `kidnews-earth`), as its `main` branch. Its exit status SHALL be wrangler's. With `--build-only`, it SHALL build `dist/` and stop without uploading.

#### Scenario: Normal deploy

- **WHEN** deploy runs with Cloudflare credentials available
- **THEN** `dist/` is uploaded to the `kidnews-earth` project's `main` branch, and deploy exits with wrangler's status

#### Scenario: Build only

- **WHEN** deploy runs with `--build-only`
- **THEN** `dist/` is built and nothing is uploaded

#### Scenario: Node.js missing

- **WHEN** `npx` isn't installed
- **THEN** deploy stops with "npx not found. Install Node.js to deploy."
