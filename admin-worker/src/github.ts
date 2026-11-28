/** "Publish now": asks GitHub to run the daily workflow's publish job.
 * Same request as scheduler/src/dispatch.ts, with task "publish" only, so it
 * publishes approved stories and deploys the site but drafts nothing.
 * The workflow's concurrency group stops it overlapping a daily run. */

export interface GitHubEnv {
  GITHUB_TOKEN?: string; // secret: fine-grained, this repo only, Actions read and write
  REPO: string; // owner/name
  WORKFLOW: string; // workflow file name
  REF: string; // branch
}

export class PublishFailed extends Error {}

export function publishConfigured(env: GitHubEnv): boolean {
  return Boolean(env.GITHUB_TOKEN?.trim() && env.REPO && env.WORKFLOW && env.REF);
}

export function actionsUrl(env: GitHubEnv): string {
  return `https://github.com/${env.REPO}/actions/workflows/${env.WORKFLOW}`;
}

export async function dispatchPublish(env: GitHubEnv): Promise<void> {
  if (!publishConfigured(env)) {
    throw new PublishFailed("Publish now isn't set up: the GITHUB_TOKEN secret is missing.");
  }
  const url = `https://api.github.com/repos/${env.REPO}/actions/workflows/${env.WORKFLOW}/dispatches`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN!.trim()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "kidnews-admin",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ref: env.REF, inputs: { task: "publish" } }),
  });
  // GitHub answers 204 No Content when the run is queued.
  if (response.status !== 204) {
    // Status only: the body could echo request details.
    const hint = response.status === 401 ? " The token may have expired." : "";
    throw new PublishFailed(`GitHub didn't start the publish job (HTTP ${response.status}).${hint}`);
  }
}
