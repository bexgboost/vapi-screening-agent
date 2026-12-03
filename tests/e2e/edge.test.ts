import { randomUUID } from "node:crypto";
import { runs, tasks, wait } from "@trigger.dev/sdk";
import { describe, expect, it } from "vitest";
import { esc } from "../../src/lib/report";
import { CANT, candidateAddress, email, emailsTo, fakeCall, finished, postSigned, runsTagged, screenRunId, sleep, SUBSCRIBER_TASK, until, waitingFor } from "./helpers";

const python = { kind: "language" as const, project: "", subject: "Python", quote: "I mostly write Python." };
const rust = { kind: "project" as const, project: "rust-log-parser", subject: "a Rust log parser", quote: "I built rust-log-parser." };

async function subscriberRunCount(since: Date) {
  return (await runs.list({ taskIdentifier: SUBSCRIBER_TASK, from: since, limit: 100 })).data.length;
}

describe("edge cases", () => {
  it("E4 expiry ends the run and sends the candidate nothing", async () => {
    const callId = randomUUID();
    const handle = await tasks.trigger(
      "screen-candidate",
      { callId, githubUsername: "", candidateEmail: candidateAddress(callId), claims: [], decisionTimeout: "15s" },
      { tags: [`call_${callId}`] },
    );
    const w = await waitingFor(handle.id, 60_000);
    const run = await finished(handle.id, 120_000);
    expect(run.output).toMatchObject({ decision: "expired", candidateEmailId: null });
    expect((await wait.retrieveToken(w.decisionTokenId)).status).toBe("TIMED_OUT");
    expect(await emailsTo(candidateAddress(callId))).toHaveLength(0);
  });

  it("E5 says why nothing was checked: no claims, no username, unknown user", async () => {
    const cases = [
      { githubUsername: "bexgboost", claims: [], reason: "The call gave no project claims to check." },
      { githubUsername: "", claims: [python], reason: "The candidate did not enter a GitHub username." },
      { githubUsername: `nouser-${randomUUID().slice(0, 12)}`, claims: [python], reason: "GitHub has no user named" },
    ];
    for (const c of cases) {
      const call = fakeCall({ githubUsername: c.githubUsername, claims: c.claims });
      await postSigned(call.body);
      const runId = await screenRunId(call.callId);
      const w = await waitingFor(runId, 120_000);
      expect(w.report.skipReason).toContain(c.reason);
      expect((await email(w.managerEmailId)).html).toContain(esc(c.reason));
      await runs.cancel(runId);
    }
  });

  // A cancel stands in for "fails after its retries": the parent sees the same not-ok child result either way.
  it("E6 a claim check that fails still gives a report with 'GitHub check failed'", async () => {
    const call = fakeCall({ githubUsername: "bexgboost", claims: [python, rust] });
    await postSigned(call.body);
    const runId = await screenRunId(call.callId);
    const children = await until("two check-claim runs", async () => {
      const list = await runsTagged("check-claim", call.tag);
      return list.length === 2 ? list : undefined;
    }, 90_000);
    await runs.cancel(children[0].id);
    const w = await waitingFor(runId);
    const failed = w.report.claims.filter((c) => c.note === "GitHub check failed.");
    expect(failed).toHaveLength(1);
    expect(failed[0].verdict).toBe(CANT);
    expect(w.report.claims).toHaveLength(2);
    await runs.cancel(runId);
  });

  it("E7 starts no run for a bad signature or for another event type", async () => {
    const since = new Date();
    const badSig = fakeCall({ githubUsername: "bexgboost", claims: [python] });
    await postSigned(badSig.body, "not-the-secret");
    const otherType = fakeCall({ githubUsername: "bexgboost", claims: [python], type: "status-update" });
    await postSigned(otherType.body);
    await sleep(20_000);
    expect(await runsTagged("screen-candidate", badSig.tag)).toHaveLength(0);
    expect(await runsTagged("screen-candidate", otherType.tag)).toHaveLength(0);
    expect(await subscriberRunCount(since)).toBe(0);
  });

  it("E8 the same report twice, or a changed copy with the same call ID, starts one run", async () => {
    const call = fakeCall({ githubUsername: "bexgboost", claims: [] });
    await postSigned(call.body);
    await postSigned(call.body);
    const changed = JSON.parse(call.body);
    changed.message.timestamp += 1;
    await postSigned(JSON.stringify(changed));
    const runId = await screenRunId(call.callId);
    await waitingFor(runId, 120_000);
    await sleep(15_000);
    expect(await runsTagged("screen-candidate", call.tag)).toHaveLength(1);
    await runs.cancel(runId);
  });
});
