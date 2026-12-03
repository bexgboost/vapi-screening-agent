import { afterEach, describe, expect, it, vi } from "vitest";
import { listPublicRepos, makeRepoAccess, type Repo } from "../../src/lib/github";

const apiRepo = (i: number, extra: Record<string, unknown> = {}) => ({
  name: `repo-${i}`,
  description: null,
  language: "Python",
  stargazers_count: 0,
  fork: false,
  private: false,
  default_branch: "main",
  ...extra,
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe("listPublicRepos", () => {
  it("U1 reads every page, however many repos the user has", async () => {
    const pages = [
      Array.from({ length: 100 }, (_, i) => apiRepo(i)),
      Array.from({ length: 100 }, (_, i) => apiRepo(100 + i)),
      Array.from({ length: 50 }, (_, i) => apiRepo(200 + i)),
    ];
    const fetchMock = vi.fn(async (url: string) => json(pages[Number(new URL(url).searchParams.get("page")) - 1]));
    vi.stubGlobal("fetch", fetchMock);
    const repos = await listPublicRepos("octo-example");
    expect(repos).toHaveLength(250);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("U2 drops private repos", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([apiRepo(1), apiRepo(2, { private: true })])));
    const repos = await listPublicRepos("octo-example");
    expect(repos?.map((r) => r.name)).toEqual(["repo-1"]);
  });

  it("U3 returns null when the user does not exist", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "Not Found" }, 404)));
    expect(await listPublicRepos("no-such-user")).toBeNull();
  });
});

describe("makeRepoAccess", () => {
  const repos: Repo[] = [{ name: "price-tracker", description: null, language: "Python", stars: 3, fork: false, defaultBranch: "main" }];

  it("U4 refuses repos outside the public list and never calls GitHub for them", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const access = makeRepoAccess("octo-example", repos, new Map());
    expect(await access.readFile("secret-repo", "package.json")).toEqual({ error: expect.stringContaining("public") });
    expect(await access.listFiles("secret-repo")).toEqual({ error: expect.stringContaining("public") });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("U4 refuses paths that climb out of the repo and never calls GitHub for them", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const fetched = new Map<string, string>();
    const access = makeRepoAccess("octo-example", repos, fetched);
    for (const path of ["../other/contents/package.json", "src/../../x", "./package.json", "src//x"]) {
      expect(await access.readFile("price-tracker", path)).toEqual({ error: "File not found." });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fetched.size).toBe(0);
  });

  it("U4 records every file it reads", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("requests==2.32.0\n", { status: 200 })));
    const fetched = new Map<string, string>();
    const access = makeRepoAccess("octo-example", repos, fetched);
    expect(await access.readFile("Price-Tracker", "requirements.txt")).toEqual({ content: "requests==2.32.0\n" });
    expect(fetched.get("price-tracker/requirements.txt")).toBe("requests==2.32.0\n");
  });
});
