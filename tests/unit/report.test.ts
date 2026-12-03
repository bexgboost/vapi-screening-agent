import { afterEach, describe, expect, it, vi } from "vitest";
import { candidateEmail, managerEmail, type Report } from "../../src/lib/report";
import { buildReport } from "../../src/trigger/screen-candidate";

const report: Report = {
  username: "octo-example",
  profileUrl: "https://github.com/octo-example",
  repoCount: 12,
  skipReason: null,
  claims: [
    {
      claim: { kind: "library", project: "scraper", subject: "LangGraph", quote: "It uses <script>LangGraph</script>." },
      verdict: "Verified",
      evidenceUrl: "https://github.com/octo-example/scraper/blob/main/requirements.txt",
      note: "The agent found langgraph in requirements.txt.",
      toolCalls: ["readFile"],
    },
    {
      claim: { kind: "project", project: "rust-log-parser", subject: "a Rust log parser", quote: "I built a Rust log parser." },
      verdict: "Can't verify from public GitHub",
      evidenceUrl: null,
      note: "The agent found no repo named rust-log-parser and no Rust repo.",
      toolCalls: [],
    },
  ],
};
const decisionUrl = "http://localhost:3000/decide/waitpoint_abc";

describe("managerEmail", () => {
  it("R1 shows the username, the profile link, the disclaimer, each verdict and the decision link", () => {
    const { html } = managerEmail(report, decisionUrl);
    expect(html).toContain('href="https://github.com/octo-example"');
    expect(html).toContain("does not check who owns");
    expect(html).toContain("Verified");
    expect(html).toContain("Can&#39;t verify from public GitHub");
    expect(html).toContain('href="https://github.com/octo-example/scraper/blob/main/requirements.txt"');
    expect(html).toContain(decisionUrl);
    expect(html).not.toContain("<script>");
  });

  it("R2 says why nothing was checked", () => {
    const { html } = managerEmail({ ...report, claims: [], skipReason: "The call gave no project claims to check." }, decisionUrl);
    expect(html).toContain("The call gave no project claims to check.");
  });
});

describe("candidateEmail", () => {
  it("R3 approve sends the booking link and nothing from the report", () => {
    const { html } = candidateEmail({ decision: "approve", reason: "" }, report, "https://cal.com/brightwater/second-round");
    expect(html).toContain("https://cal.com/brightwater/second-round");
    expect(html).not.toContain("/decide/");
  });

  it("R4 reject sends notes for claims that are not Verified and the typed reason, never the report or decision link", () => {
    const { html } = candidateEmail({ decision: "reject", reason: "We need more backend work." }, report, "https://cal.com/x");
    expect(html).toContain("The agent found no repo named rust-log-parser and no Rust repo.");
    expect(html).toContain("We need more backend work.");
    expect(html).not.toContain("/decide/");
    expect(html).not.toContain("Claim report");
    expect(html).not.toContain("requirements.txt");
    const noReason = candidateEmail({ decision: "reject", reason: "" }, report, "https://cal.com/x");
    expect(noReason.html).not.toContain("Note from the hiring manager");
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("buildReport", () => {
  it("U5 explains each reason that nothing was checked", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
    const claim = { kind: "language" as const, project: "", subject: "Python", quote: "Python." };
    expect((await buildReport("octo-example", [claim], "t")).skipReason).toBe("octo-example has no public repos.");
    expect((await buildReport("", [claim], "t")).skipReason).toBe("The candidate did not enter a GitHub username.");
    expect((await buildReport("bad name!", [claim], "t")).skipReason).toBe('GitHub has no user named "bad name!".');
  });
});
