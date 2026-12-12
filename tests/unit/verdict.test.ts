import { describe, expect, it } from "vitest";
import type { Claim } from "../../src/lib/call-report";
import type { Repo } from "../../src/lib/github";
import { checkEvidence, failedClaim, type ModelVerdict } from "../../src/lib/verdict";

const repos: Repo[] = [
  { name: "scraper", description: null, language: "Python", stars: 2, fork: false, defaultBranch: "main" },
  { name: "forked-lib", description: null, language: "Python", stars: 0, fork: true, defaultBranch: "main" },
];
const lib = (subject: string): Claim => ({ kind: "library", project: "scraper", subject, quote: `It uses ${subject}.` });
const mv = (verdict: ModelVerdict["verdict"], repo: string | null, path: string | null): ModelVerdict => ({
  verdict,
  repo,
  path,
  summary: "The agent found one file and nothing else.",
});
const ctx = (files: Record<string, string>) => ({ username: "octo-example", repos, fetched: new Map(Object.entries(files)) });

describe("checkEvidence", () => {
  it("V1 keeps Verified for a library in a dependency file that the agent read", () => {
    const r = checkEvidence(lib("LangGraph"), mv("Verified", "scraper", "requirements.txt"), ctx({ "scraper/requirements.txt": "langgraph==0.4\n" }));
    expect(r.verdict).toBe("Verified");
    expect(r.evidenceUrl).toBe("https://github.com/octo-example/scraper/blob/main/requirements.txt");
  });

  it("V2 lowers Verified to Partly verified when the only sign is a README", () => {
    const r = checkEvidence(lib("Django"), mv("Verified", "scraper", "README.md"), ctx({ "scraper/README.md": "Built with Django." }));
    expect(r.verdict).toBe("Partly verified");
    expect(r.note).toMatch(/dependency file or an import line/);
  });

  it("V3 lowers Verified to Partly verified when the only sign is a notebook", () => {
    const r = checkEvidence(lib("Django"), mv("Verified", "scraper", "nb/demo.ipynb"), ctx({ "scraper/nb/demo.ipynb": '{"cells":["import django"]}' }));
    expect(r.verdict).toBe("Partly verified");
  });

  it("V4 gives Can't verify when the cited file was never read, whatever the model says", () => {
    const r = checkEvidence(lib("Rust"), mv("Verified", "scraper", "Cargo.toml"), ctx({}));
    expect(r.verdict).toBe("Can't verify from public GitHub");
    expect(r.evidenceUrl).toBeNull();
  });

  it("V5 gives Can't verify when the cited repo is not in the public list", () => {
    const r = checkEvidence(lib("LangGraph"), mv("Verified", "private-repo", "requirements.txt"), ctx({ "private-repo/requirements.txt": "langgraph" }));
    expect(r.verdict).toBe("Can't verify from public GitHub");
  });

  it("V6 lowers a language claim when the repo's main language differs", () => {
    const claim: Claim = { kind: "language", project: "scraper", subject: "Rust", quote: "My scraper is written in Rust." };
    const r = checkEvidence(claim, mv("Verified", "scraper", "main.py"), ctx({ "scraper/main.py": "print(1)" }));
    expect(r.verdict).toBe("Partly verified");
    expect(r.note).toContain("Python");
  });

  it("V11 lowers a language claim that cites a prose file, with a note that names the file", () => {
    const claim: Claim = { kind: "language", project: "scraper", subject: "Python", quote: "My scraper is written in Python." };
    const r = checkEvidence(claim, mv("Verified", "scraper", "README.md"), ctx({ "scraper/README.md": "A Python scraper." }));
    expect(r.verdict).toBe("Partly verified");
    expect(r.note).toBe("The agent cited scraper/README.md, which is not a source file.");
  });

  it("V12 matches a library name that the call transcript split into words", () => {
    const req = ctx({ "scraper/requirements.txt": "langgraph==0.4\nfirecrawl-py==1.0\n" });
    expect(checkEvidence(lib("lang graph"), mv("Verified", "scraper", "requirements.txt"), req).verdict).toBe("Verified");
    expect(checkEvidence(lib("fire crawl"), mv("Verified", "scraper", "requirements.txt"), req).verdict).toBe("Verified");
    const src = ctx({ "scraper/agent.py": "import os\nfrom langgraph.graph import StateGraph\n" });
    expect(checkEvidence(lib("Lang-Graph"), mv("Verified", "scraper", "agent.py"), src).verdict).toBe("Verified");
  });

  it("V13 still lowers a library that the file does not list, a name split over two lines, and a name with no letters", () => {
    const req = ctx({ "scraper/requirements.txt": "lang\ngraph\nrequests==2.32\n" });
    expect(checkEvidence(lib("Django"), mv("Verified", "scraper", "requirements.txt"), req).verdict).toBe("Partly verified");
    expect(checkEvidence(lib("lang graph"), mv("Verified", "scraper", "requirements.txt"), req).verdict).toBe("Partly verified");
    expect(checkEvidence(lib("++"), mv("Verified", "scraper", "requirements.txt"), req).verdict).toBe("Partly verified");
  });

  it("V10 checks a language claim with no project against the language most own repos use", () => {
    const many: Repo[] = [
      ...repos,
      { name: "app-a", description: null, language: "TypeScript", stars: 0, fork: false, defaultBranch: "main" },
      { name: "app-b", description: null, language: "TypeScript", stars: 0, fork: false, defaultBranch: "main" },
    ];
    const claim: Claim = { kind: "language", project: "", subject: "Python", quote: "I mostly write Python." };
    const fetched = new Map([["scraper/main.py", "print(1)"], ["app-a/index.ts", "export {}"]]);
    const py = checkEvidence(claim, mv("Verified", "scraper", "main.py"), { username: "octo-example", repos: many, fetched });
    expect(py.verdict).toBe("Partly verified");
    expect(py.note).toContain("typescript");
    const ts: Claim = { ...claim, subject: "TypeScript", quote: "I mostly write TypeScript." };
    expect(checkEvidence(ts, mv("Verified", "app-a", "index.ts"), { username: "octo-example", repos: many, fetched }).verdict).toBe("Verified");
  });

  it("V7 lowers a project claim that points at a fork and keeps one that points at an own repo", () => {
    const claim: Claim = { kind: "project", project: "scraper", subject: "a web scraper", quote: "I built a scraper." };
    expect(checkEvidence(claim, mv("Verified", "forked-lib", "README.md"), ctx({ "forked-lib/README.md": "x" })).verdict).toBe("Partly verified");
    expect(checkEvidence(claim, mv("Verified", "scraper", "README.md"), ctx({ "scraper/README.md": "x" })).verdict).toBe("Verified");
  });

  it("V8 passes Can't verify through with the model's one-sentence summary", () => {
    const r = checkEvidence(lib("Rust"), mv("Can't verify from public GitHub", null, null), ctx({}));
    expect(r).toMatchObject({ verdict: "Can't verify from public GitHub", evidenceUrl: null, note: "The agent found one file and nothing else." });
  });

  it("V9 keeps Verified for an import line in a source file", () => {
    const r = checkEvidence(lib("httpx"), mv("Verified", "scraper", "app/client.py"), ctx({ "scraper/app/client.py": "import os\nimport httpx\n" }));
    expect(r.verdict).toBe("Verified");
  });

  it("failedClaim marks a claim whose check failed", () => {
    expect(failedClaim(lib("Rust"))).toMatchObject({ verdict: "Can't verify from public GitHub", note: "GitHub check failed.", evidenceUrl: null });
  });
});
