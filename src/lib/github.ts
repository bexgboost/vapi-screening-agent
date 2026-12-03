import { z } from "zod";

const API = "https://api.github.com";
const NOT_PUBLIC = "No public repo with that name belongs to this user.";

export const RepoSchema = z.object({
  name: z.string(),
  description: z.string().nullable(),
  language: z.string().nullable(),
  stars: z.number(),
  fork: z.boolean(),
  defaultBranch: z.string(),
});
export type Repo = z.infer<typeof RepoSchema>;

// Keys are `${repo.name}/${path}`; values are file contents.
export type Fetched = Map<string, string>;

export function isValidUsername(username: string): boolean {
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(username);
}

function gh(path: string, accept = "application/vnd.github+json"): Promise<Response> {
  return fetch(`${API}${path}`, {
    headers: {
      Accept: accept,
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
}

async function fail(res: Response, what: string): Promise<never> {
  throw new Error(`GitHub ${what} failed with ${res.status}: ${await res.text()}`);
}

type ApiRepo = {
  name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  fork: boolean;
  private: boolean;
  default_branch: string;
};

export async function listPublicRepos(username: string): Promise<Repo[] | null> {
  const repos: Repo[] = [];
  for (let page = 1; ; page++) {
    const res = await gh(`/users/${encodeURIComponent(username)}/repos?type=owner&per_page=100&page=${page}`);
    if (res.status === 404) return null;
    if (!res.ok) await fail(res, "repo list");
    const batch = (await res.json()) as ApiRepo[];
    for (const r of batch) {
      if (r.private) continue;
      repos.push({
        name: r.name,
        description: r.description,
        language: r.language,
        stars: r.stargazers_count,
        fork: r.fork,
        defaultBranch: r.default_branch,
      });
    }
    if (batch.length < 100) return repos;
  }
}

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

async function fileTree(username: string, repo: Repo): Promise<{ paths: string[]; truncated: boolean }> {
  const res = await gh(
    `/repos/${username}/${encodeURIComponent(repo.name)}/git/trees/${encodeURIComponent(repo.defaultBranch)}?recursive=1`,
  );
  // 409 means the repo is empty.
  if (res.status === 404 || res.status === 409) return { paths: [], truncated: false };
  if (!res.ok) await fail(res, "file list");
  const body = (await res.json()) as { tree: Array<{ path: string; type: string }>; truncated: boolean };
  const paths = body.tree.filter((e) => e.type === "blob").map((e) => e.path);
  return { paths: paths.slice(0, 3000), truncated: body.truncated || paths.length > 3000 };
}

async function fileContent(username: string, repo: Repo, path: string): Promise<string | null> {
  const res = await gh(
    `/repos/${username}/${encodeURIComponent(repo.name)}/contents/${encodePath(path)}?ref=${encodeURIComponent(repo.defaultBranch)}`,
    "application/vnd.github.raw",
  );
  if (res.status === 404) return null;
  if (!res.ok) await fail(res, "file read");
  return (await res.text()).slice(0, 20_000);
}

export function fileUrl(username: string, repo: Repo, path: string): string {
  return `https://github.com/${username}/${repo.name}/blob/${repo.defaultBranch}/${encodePath(path)}`;
}

export function findRepo(repos: Repo[], name: string): Repo | undefined {
  return repos.find((r) => r.name.toLowerCase() === name.toLowerCase());
}

// The only way the agent reaches GitHub. It refuses any repo outside the public list.
export function makeRepoAccess(username: string, repos: Repo[], fetched: Fetched) {
  return {
    async listFiles(repoName: string) {
      const repo = findRepo(repos, repoName);
      if (!repo) return { error: NOT_PUBLIC };
      return fileTree(username, repo);
    },
    async readFile(repoName: string, path: string) {
      const repo = findRepo(repos, repoName);
      if (!repo) return { error: NOT_PUBLIC };
      // fetch resolves "." and ".." in the URL, so such a path would leave this repo.
      if (path.split("/").some((s) => s === "." || s === ".." || s === "")) return { error: "File not found." };
      const content = await fileContent(username, repo, path);
      if (content === null) return { error: "File not found." };
      fetched.set(`${repo.name}/${path}`, content);
      return { content };
    },
  };
}
