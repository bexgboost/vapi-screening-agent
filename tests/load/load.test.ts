import { runs } from "@trigger.dev/sdk";
import { expect, it } from "vitest";
import { email, fakeCall, postSigned, runsTagged, screenRunId, waitingFor } from "../e2e/helpers";

const claims = [
  { kind: "language" as const, project: "", subject: "Python", quote: "I mostly write Python." },
  { kind: "library" as const, project: "firecrawl-scraping-agent", subject: "LangGraph", quote: "It uses LangGraph." },
  { kind: "project" as const, project: "rust-log-parser", subject: "a Rust log parser", quote: "I built a Rust log parser." },
];

it("L1 four candidates with 30+ public repos each get report emails within 5 minutes, with no rate limit error", async () => {
  const calls = Array.from({ length: 4 }, () => fakeCall({ githubUsername: "bexgboost", claims }));
  const start = Date.now();
  await Promise.all(calls.map((c) => postSigned(c.body)));
  const results = await Promise.all(
    calls.map(async (call) => {
      const runId = await screenRunId(call.callId);
      const w = await waitingFor(runId, 300_000);
      const sentAt = new Date((await email(w.managerEmailId)).created_at).getTime();
      return { call, runId, w, seconds: (sentAt - start) / 1000 };
    }),
  );
  for (const { call, runId, w, seconds } of results) {
    expect(w.report.repoCount).toBeGreaterThanOrEqual(30);
    expect(seconds).toBeLessThan(300);
    expect(w.report.claims.some((c) => c.note === "GitHub check failed.")).toBe(false);
    for (const child of await runsTagged("check-claim", call.tag)) {
      const run = await runs.retrieve(child.id);
      expect(run.status).toBe("COMPLETED");
      expect(run.error).toBeUndefined();
    }
    await runs.cancel(runId);
  }
  console.log(results.map((r) => `${r.call.callId.slice(0, 8)}: ${r.seconds.toFixed(0)}s`).join("\n"));
});
