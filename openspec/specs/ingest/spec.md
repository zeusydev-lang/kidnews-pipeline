# ingest Specification

## Purpose

Ingest gets the day's source material: it fetches the NASA Earth Observatory "Image of the Day" feed, turns each usable item into an article (title, link, author, date, body text, main image, image credit), and picks the one article the daily run will turn into a story. It runs before any model call, so an article that is already stored costs nothing. Article text is untrusted data: ingest only extracts it, and later steps pass it to the model as material, never as instructions.

## Requirements

### Requirement: Fetch the feed safely

The system SHALL download the feed from `https://science.nasa.gov/feed/earth-observatory/image-of-the-day` with a plain HTTP GET, a 30-second timeout and the user agent `kidnews-pipeline/1.0 (educational project)`. It SHALL read at most 10 MB, and it SHALL report every fetch failure as a source error that stops the run.

#### Scenario: Feed downloads normally

- **WHEN** the feed responds with a body under 10 MB
- **THEN** the body is decoded as UTF-8, replacing invalid bytes, and passed on for parsing

#### Scenario: Network failure

- **WHEN** the request fails with a network or HTTP error, or times out
- **THEN** a source error naming the error type is raised and the run exits with status 1 without calling any model

#### Scenario: Oversized feed

- **WHEN** the response is larger than 10 MB
- **THEN** a source error "Feed is unexpectedly large" is raised and nothing is parsed

### Requirement: Parse the feed as XML, repairing NASA's known defect

The system SHALL repair the feed's missing space between adjacent `xmlns:` attributes before parsing it as XML, and SHALL treat XML that still doesn't parse, or has no `channel`, as a source error.

#### Scenario: Feed with the known namespace defect

- **WHEN** the feed contains `"xmlns:media=` with no space after the previous attribute's closing quote
- **THEN** a space is inserted and the feed parses successfully

#### Scenario: Broken XML

- **WHEN** the repaired feed still isn't valid XML
- **THEN** a source error "Feed isn't valid XML" is raised

#### Scenario: No channel

- **WHEN** the XML has no `channel` element
- **THEN** a source error "Feed has no channel" is raised

### Requirement: Keep only usable Earth Observatory items

The system SHALL turn a feed item into an article only if it has a non-empty title, a link starting with `https://science.nasa.gov/earth/earth-observatory/`, non-empty `content:encoded` HTML, and at least one body paragraph. Other items SHALL be skipped silently. Articles SHALL keep the feed's order, which is newest first.

#### Scenario: Item from another part of NASA's site

- **WHEN** an item's link doesn't start with the Earth Observatory prefix
- **THEN** the item is skipped and the other items are still returned

#### Scenario: Item with no story paragraphs

- **WHEN** every paragraph of an item's content is a credit line, or there are none
- **THEN** the item is skipped

#### Scenario: Order preserved

- **WHEN** the feed lists items A, B, C
- **THEN** the articles are returned in the order A, B, C

### Requirement: Separate the body text from credit lines

The system SHALL take the article body from the content's `wp-block-paragraph` paragraphs, with tags removed, HTML entities decoded and whitespace collapsed. Paragraphs that look like credit lines (for example "Image by…", "Story by…", "Astronaut photograph…", ©, "copyright", "courtesy of") SHALL be excluded from the body. The remaining paragraphs SHALL be joined with blank lines.

#### Scenario: Credit paragraph removed from the body

- **WHEN** the content has three story paragraphs and a final "NASA Earth Observatory images by … Story by …" paragraph
- **THEN** the article text contains only the three story paragraphs, separated by blank lines

#### Scenario: Markup cleaned

- **WHEN** a paragraph contains inline tags and entities such as `<a>`, `<em>` or `&amp;`
- **THEN** the text keeps the words, drops the tags and decodes the entities

### Requirement: Record a short image credit

The system SHALL use the last credit paragraph as the image credit, or none if there is no credit paragraph. A credit longer than 300 characters SHALL be shortened to its first sentence plus any "Story by" sentence. If that is still too long, it SHALL be cut to 299 characters followed by "…".

#### Scenario: Long astronaut-photo credit

- **WHEN** the credit is an astronaut-photo credit of about 850 characters, with camera details
- **THEN** the stored credit is its first sentence plus the "Story by" sentence, at most 300 characters

#### Scenario: No credit paragraph

- **WHEN** no paragraph matches the credit patterns
- **THEN** the article has no image credit

### Requirement: Use only NASA-hosted, freely reusable images

The system SHALL choose as the main image the first `<img>` whose `src` starts with `https://assets.science.nasa.gov/` and whose `alt` text is non-empty, and SHALL keep that alt text as the image description. If any credit paragraph shows third-party ownership (©, "copyright", "all rights reserved", or "courtesy of" anyone other than NASA), the system SHALL drop the image and its description but keep the article.

#### Scenario: Image from another host

- **WHEN** the first image is hosted outside `assets.science.nasa.gov` and a later NASA-hosted image has alt text
- **THEN** the later NASA-hosted image is chosen

#### Scenario: Image without a description

- **WHEN** a NASA-hosted image has an empty or missing `alt`
- **THEN** it is passed over in favor of the next qualifying image, or no image is chosen

#### Scenario: Copyrighted photograph

- **WHEN** a credit paragraph reads "Photograph © …"
- **THEN** the article has no image URL or description, and its text and credit are kept

#### Scenario: Courtesy of NASA

- **WHEN** the credit says "courtesy of NASA"
- **THEN** the image is kept

### Requirement: Capture article metadata

The system SHALL record for each article the author (`dc:creator`, or none if empty), the publication date (the date part of `pubDate`, or none if missing or unparseable), a summary (the first paragraph of `description`, or empty), the categories other than "Earth Observatory", and a SHA-256 hash of the body text.

#### Scenario: Unparseable date

- **WHEN** `pubDate` is missing or isn't a valid RFC 822 date
- **THEN** the article has no publication date and is still returned

#### Scenario: Text hash follows the text

- **WHEN** two articles differ only in their body text
- **THEN** their text hashes differ

### Requirement: Pick one article that isn't stored yet

The system SHALL pick the first article, in feed order, whose link isn't already stored for the NASA Earth Observatory publisher. It SHALL check this with the agent's database login before any model call. When given an explicit article URL, it SHALL consider only the feed article with that URL, ignoring a trailing slash.

#### Scenario: Newest article is new

- **WHEN** the newest article in the feed isn't stored
- **THEN** it is picked

#### Scenario: Newest article already stored

- **WHEN** the newest article is stored but the second newest isn't
- **THEN** the second newest is picked

#### Scenario: Everything already stored

- **WHEN** every article in the feed is already stored
- **THEN** the run prints "Nothing new in the feed. Every article is already stored.", makes no model call, saves nothing and exits with status 0

#### Scenario: Explicit URL in the feed

- **WHEN** the run is given `--url` for an article in the feed that isn't stored
- **THEN** that article is picked, whatever its position in the feed

#### Scenario: Explicit URL not in the feed

- **WHEN** the run is given `--url` for a URL that isn't in the current feed
- **THEN** the run stops with "<url> isn't in the current feed." and exit status 1

#### Scenario: Explicit URL already stored

- **WHEN** the run is given `--url` for an article that is already stored
- **THEN** nothing is picked and the run ends as "Nothing new in the feed", with exit status 0
