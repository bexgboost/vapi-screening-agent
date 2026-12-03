import { runs, wait } from "@trigger.dev/sdk";
import { expect, it } from "vitest";
import { fakeCall, finished, postSigned, screenRunId, sleep, waitingFor } from "../e2e/helpers";

it("PR2 Cloud does not bill the run while it waits for the hiring manager", async () => {
  expect(process.env.TRIGGER_SECRET_KEY).toMatch(/^tr_prod_/);
  const call = fakeCall({ githubUsername: "bexgboost", claims: [] });
  expect((await postSigned(call.body)).ok).toBe(true);
  const runId = await screenRunId(call.callId);
  const w = await waitingFor(runId, 180_000);
  await sleep(10 * 60_000);
  await wait.completeToken(w.decisionTokenId, { decision: "approve", reason: "" });
  const run = await finished(runId, 180_000);
  const wallMs = run.finishedAt!.getTime() - run.startedAt!.getTime();
  console.log({ wallMs, durationMs: run.durationMs, costInCents: run.costInCents });
  expect(wallMs).toBeGreaterThan(10 * 60_000);
  expect(run.durationMs).toBeLessThan(2 * 60_000);
}, 25 * 60_000);
