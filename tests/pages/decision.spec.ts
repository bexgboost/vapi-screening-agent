import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { tasks } from "@trigger.dev/sdk";
import { candidateAddress, emailsTo, finished, sleep, waitingFor } from "../e2e/helpers";

async function startWaitingRun(decisionTimeout?: string) {
  const callId = randomUUID();
  const handle = await tasks.trigger(
    "screen-candidate",
    { callId, githubUsername: "", candidateEmail: candidateAddress(callId), claims: [], ...(decisionTimeout ? { decisionTimeout } : {}) },
    { tags: [`call_${callId}`] },
  );
  const w = await waitingFor(handle.id, 60_000);
  return { runId: handle.id, callId, tokenId: w.decisionTokenId };
}

test("PG2 approve once, then the page shows the decision and a second try changes nothing", async ({ page }) => {
  const { runId, callId, tokenId } = await startWaitingRun();
  await page.goto(`/decide/${tokenId}`);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Decision already made: Approved")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reject" })).toHaveCount(0);
  const run = await finished(runId);
  expect(run.output.decision).toBe("approve");
  await sleep(10_000);
  expect(await emailsTo(candidateAddress(callId))).toHaveLength(1);
});

test("PG3 an expired decision says so", async ({ page }) => {
  const { runId, tokenId } = await startWaitingRun("10s");
  await finished(runId, 120_000);
  await page.goto(`/decide/${tokenId}`);
  await expect(page.getByText("This decision has expired.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
});
