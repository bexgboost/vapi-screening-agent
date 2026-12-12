import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { wait } from "@trigger.dev/sdk";
import { VapiClient } from "@vapi-ai/server-sdk";
import { QUESTION_KEYS } from "../../src/lib/questions";
import { env, finished, screenRunId, until, waitingFor } from "../e2e/helpers";
import { botCall } from "./candidate-bot";

const vapi = new VapiClient({ token: env("VAPI_PRIVATE_KEY") });
const MONOLOGUE = "I want to tell you about every project I have ever worked on, one by one, in full detail, without stopping. ".repeat(20);

test("LV1 a browser call ends in a claim report and an approval email", async () => {
  const { callId } = await botCall({ email: `delivered+live-${randomUUID().slice(0, 8)}@resend.dev` });
  // The questions that were asked came in the fixed order.
  // Vapi fills in the transcript a few seconds after the page shows "Call ended".
  const call = await until("the ended call with its transcript", async () => {
    const c = await vapi.calls.get({ id: callId });
    return c.status === "ended" && c.messages?.length ? c : undefined;
  });
  const said = (call.messages ?? [])
    .filter((m) => "role" in m && (m.role === "bot" || m.role === "assistant"))
    .map((m) => ("message" in m ? String(m.message) : "").toLowerCase());
  const order = said.flatMap((t) => QUESTION_KEYS.map((k, i) => (t.includes(k) ? i : -1)).filter((i) => i >= 0));
  expect(order.length).toBeGreaterThanOrEqual(4);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  // The variables from the page reached the run, and the report email went out.
  const runId = await screenRunId(callId);
  const w = await waitingFor(runId);
  expect(w.report.username).toBe("bexgboost");
  expect(w.report.repoCount).toBeGreaterThan(0);
  expect(w.report.claims.length).toBeGreaterThanOrEqual(3);
  await wait.completeToken(w.decisionTokenId, { decision: "approve", reason: "" });
  expect((await finished(runId)).output.candidateEmailId).toBeTruthy();
});

test("LV2 a candidate who never stops talking is cut off at 5 minutes", async () => {
  const { callId, seconds } = await botCall({ email: `delivered+nonstop-${randomUUID().slice(0, 8)}@resend.dev`, nonstop: MONOLOGUE, maxMs: 360_000 });
  expect(seconds).toBeLessThanOrEqual(310);
  // Vapi sets the ended reason a few seconds after the page shows "Call ended".
  const call = await until("the ended call", async () => {
    const c = await vapi.calls.get({ id: callId });
    return c.status === "ended" ? c : undefined;
  });
  expect(call.endedReason).toBe("exceeded-max-duration");
});
