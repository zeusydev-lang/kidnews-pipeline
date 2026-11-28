import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handle } from "../src/app";
import { dispatchPublish } from "../src/github";
import { listPage } from "../src/pages";
import { env, fakeDb, ORIGIN, signedIn, STORY } from "./support";

const withToken = { ...env, GITHUB_TOKEN: "github_pat_test_not_real", DATABASE_LABEL: "production" };

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function postPublish(origin: string | null = ORIGIN): Request {
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
  if (origin !== null) headers.Origin = origin;
  return signedIn("/publish", { method: "POST", headers, body: "" });
}

const locationOf = (r: Response) => new URL(r.headers.get("Location")!, ORIGIN);

describe("dispatchPublish", () => {
  it("asks GitHub to run daily.yml on main with task publish", async () => {
    await dispatchPublish(withToken);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://api.github.com/repos/zeusydev-lang/kidnews-pipeline/actions/workflows/daily.yml/dispatches",
    );
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer github_pat_test_not_real");
    expect(JSON.parse(init.body)).toEqual({ ref: "main", inputs: { task: "publish" } });
  });

  it.each([401, 403, 404, 422, 500])("fails on HTTP %i without showing the token", async (status) => {
    fetchMock.mockResolvedValueOnce(new Response("echo github_pat_test_not_real", { status }));
    const error = (await dispatchPublish(withToken).catch((e: Error) => e)) as Error;
    expect(error.message).toContain(`HTTP ${status}`);
    expect(error.message).not.toContain("github_pat");
  });

  it("fails without a token and never calls GitHub", async () => {
    const error = (await dispatchPublish(env).catch((e: Error) => e)) as Error;
    expect(error.message).toContain("GITHUB_TOKEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /publish", () => {
  it("starts the publish job and says so", async () => {
    const db = fakeDb();
    const r = await handle(postPublish(), withToken, db.deps);
    expect(r.status).toBe(303);
    expect(locationOf(r).searchParams.get("status")).toBe("approved");
    expect(locationOf(r).searchParams.get("msg")).toBe("Publish job started. The site updates in a few minutes.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(db.calls).toHaveLength(0); // publishing is GitHub's job, not this login's
  });

  it("shows GitHub's refusal as an error", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    const r = await handle(postPublish(), withToken, fakeDb().deps);
    expect(locationOf(r).searchParams.get("error")).toBe(
      "GitHub didn't start the publish job (HTTP 401). The token may have expired.",
    );
  });

  it("explains when it isn't set up", async () => {
    const r = await handle(postPublish(), env, fakeDb().deps);
    expect(locationOf(r).searchParams.get("error")).toContain("isn't set up");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses when this page isn't on the production database", async () => {
    for (const label of ["dev", "test", ""]) {
      const r = await handle(postPublish(), { ...withToken, DATABASE_LABEL: label }, fakeDb().deps);
      expect(locationOf(r).searchParams.get("error")).toContain("only works when this page uses the production database");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses another site's form and needs Access", async () => {
    expect((await handle(postPublish("https://evil.example.com"), withToken, fakeDb().deps)).status).toBe(403);
    const anonymous = new Request(`${ORIGIN}/publish`, { method: "POST", headers: { Origin: ORIGIN } });
    expect((await handle(anonymous, withToken, fakeDb().deps)).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("GET /publish does nothing", async () => {
    const r = await handle(signedIn("/publish"), withToken, fakeDb().deps);
    expect(r.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("Publish now button", () => {
  const approved = [{ ...STORY, status: "approved" }, { ...STORY, id: "43", status: "approved" }];
  const actionsUrl = "https://github.com/zeusydev-lang/kidnews-pipeline/actions/workflows/daily.yml";

  it("shows when approved stories are waiting and it's set up", () => {
    const page = listPage(approved, "draft", { databaseLabel: "test", actionsUrl });
    expect(page).toContain("2 approved stories are waiting");
    expect(page).toContain('<form method="post" action="/publish">');
    expect(page).toContain(`href="${actionsUrl}"`);
  });

  it("is hidden without a token, with a note about the daily run", () => {
    const page = listPage(approved, "draft", { databaseLabel: "test" });
    expect(page).not.toContain('action="/publish"');
    expect(page).toContain("next daily run");
  });

  it("is hidden when nothing is waiting", () => {
    const page = listPage([STORY], "draft", { databaseLabel: "test", actionsUrl });
    expect(page).not.toContain('action="/publish"');
  });

  it("the list page hides it on dev, even with a token", async () => {
    const db = fakeDb(() => [{ ...STORY, status: "approved" }]);
    const page = await (await handle(signedIn("/stories"), { ...withToken, DATABASE_LABEL: "dev" }, db.deps)).text();
    expect(page).not.toContain('action="/publish"');
  });

  it("the list page shows it when GITHUB_TOKEN is set", async () => {
    const db = fakeDb(() => [{ ...STORY, status: "approved" }]);
    const page = await (await handle(signedIn("/stories"), withToken, db.deps)).text();
    expect(page).toContain("1 approved story is waiting");
    expect(page).toContain('action="/publish"');
  });
});
