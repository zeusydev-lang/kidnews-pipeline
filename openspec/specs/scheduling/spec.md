# scheduling Specification

## Purpose

Scheduling decides when the pipeline runs and with which keys. A GitHub Actions workflow, "Daily story", has two jobs, publish and draft, each holding only the secrets it needs. A Cloudflare cron Worker starts the workflow on time every day at 12:17 UTC, and GitHub's own schedule stays as a backup. The workflow can also be started by hand, or by the hosted admin page's "Publish now", for just one of the jobs. What each job does belongs to the publish and daily-run capabilities.

## Requirements

### Requirement: Start the daily workflow on time

A Cloudflare Worker SHALL ask GitHub, through its workflow-dispatch API, to run `daily.yml` on `main` with task `both` every day at 12:17 UTC. The Worker SHALL have no public address. The workflow SHALL also keep its own GitHub schedule at 12:17 UTC as a backup, because GitHub's schedule isn't guaranteed to fire.

#### Scenario: Cron fires

- **WHEN** the Worker's daily cron trigger fires
- **THEN** it sends exactly one dispatch request for `daily.yml` on `main` with inputs `{ task: "both" }`, using its GitHub token and API version 2022-11-28

#### Scenario: No public endpoint

- **WHEN** anyone sends an HTTP request to the Worker
- **THEN** it answers 404 "Not found." and dispatches nothing

#### Scenario: GitHub refuses

- **WHEN** GitHub answers the dispatch with anything other than 204
- **THEN** the Worker raises an error "GitHub refused the workflow dispatch: HTTP <status>", which shows in its logs, and the message never contains the token

### Requirement: Run publish and draft as separate jobs

The workflow SHALL run a publish job and a draft job, which don't wait for each other. The publish job SHALL get only the publish database login and the Cloudflare credentials. The draft job SHALL get only the agent database login, the Anthropic API key and a spending cap of $0.25. Each job SHALL check out the code without keeping Git credentials, install the locked dependencies without development tools, and time out after 15 minutes. The workflow's token SHALL only read the repository.

#### Scenario: Publish job keys

- **WHEN** the publish job runs
- **THEN** it can publish and deploy, but holds no Anthropic key or agent login

#### Scenario: Draft job keys

- **WHEN** the draft job runs
- **THEN** it can write drafts, but holds no Cloudflare credentials or publish login

### Requirement: Let a person run one job by hand

The workflow SHALL accept a manual start with a task of `both` (the default), `draft` or `publish`. A scheduled run SHALL always run both jobs. A manual start SHALL skip the job the chosen task leaves out.

#### Scenario: Publish only

- **WHEN** the workflow is started with task `publish`, for example by Publish now
- **THEN** only the publish job runs

#### Scenario: Draft only

- **WHEN** the workflow is started with task `draft`
- **THEN** only the draft job runs

### Requirement: Never run two daily workflows at once

All runs of the workflow SHALL share one concurrency group. A run that starts while another is in progress SHALL wait for it instead of cancelling it.

#### Scenario: Two triggers at 12:17

- **WHEN** the Cloudflare dispatch and GitHub's own schedule both start a run
- **THEN** the second run waits until the first has finished, then runs in full

#### Scenario: Publish now during a daily run

- **WHEN** Publish now is pressed while the daily run is in progress
- **THEN** the publish-only run waits for the daily run to finish
