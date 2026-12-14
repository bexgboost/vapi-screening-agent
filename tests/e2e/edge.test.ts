import { runs } from "@trigger.dev/sdk";
import { expect, it } from "vitest";
import { CANT } from "../../src/lib/verdict";
import { email, fakeCall, postSigned, runsTagged, screenRunId, sleep, until, waitingFor } from "./helpers";

const python = { kind: "language" as const, project: "", subject: "Python", quote: "I mostly write Python." };
const rust = { kind: "project" as const, project: "rust-log-parser", subject: "a Rust log parser", quote: "I built rust-log-parser." };

// A cancel stands in for "fails after its retries": the parent sees the same not-ok child result either way.
it("a claim check that fails still gives a report with 'GitHub check failed'", async () => {
  const call = fakeCall({ githubUsername: "bexgboost", claims: [python, rust] });
  await postSigned(call.body);
  const runId = await screenRunId(call.callId);
  const children = await until("two check-claim runs", async () => {
    const list = await runsTagged("check-claim", call.tag);
    return list.length === 2 ? list : undefined;
  }, 90_000);
  await runs.cancel(children[0].id);
  const w = await waitingFor(runId);
  expect(w.report.claims).toHaveLength(2);
  expect(w.report.claims.filter((c) => c.note === "GitHub check failed." && c.verdict === CANT)).toHaveLength(1);
  await runs.cancel(runId);
});

it("starts no run for a bad signature or for another event type", async () => {
  const since = new Date();
  const badSig = fakeCall({ githubUsername: "bexgboost", claims: [python] });
  await postSigned(badSig.body, "not-the-secret");
  const otherType = fakeCall({ githubUsername: "bexgboost", claims: [python], type: "status-update" });
  await postSigned(otherType.body);
  await sleep(20_000);
  expect(await runsTagged("screen-candidate", badSig.tag)).toHaveLength(0);
  expect(await runsTagged("screen-candidate", otherType.tag)).toHaveLength(0);
  expect((await runs.list({ taskIdentifier: "vapi-end-of-call", from: since, limit: 100 })).data).toHaveLength(0);
});

it("the same report twice, or a changed copy with the same call ID, starts one run that emails why nothing was checked", async () => {
  const call = fakeCall({ githubUsername: "bexgboost", claims: [] });
  await postSigned(call.body);
  await postSigned(call.body);
  const changed = JSON.parse(call.body);
  changed.message.timestamp += 1;
  await postSigned(JSON.stringify(changed));
  const runId = await screenRunId(call.callId);
  const w = await waitingFor(runId, 120_000);
  expect((await email(w.managerEmailId)).html).toContain("Nothing was checked.</strong> The call gave no project claims to check.");
  await sleep(15_000);
  expect(await runsTagged("screen-candidate", call.tag)).toHaveLength(1);
  await runs.cancel(runId);
});
