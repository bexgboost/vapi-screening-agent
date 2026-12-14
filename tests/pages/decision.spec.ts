import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { tasks } from "@trigger.dev/sdk";
import { candidateAddress, email, emailsTo, finished, sleep, waitingFor } from "../e2e/helpers";

// With no username, the run skips GitHub and sends the report at once.
async function startWaitingRun(decisionTimeout?: string) {
  const callId = randomUUID();
  const candidate = candidateAddress(callId);
  const payload = { callId, githubUsername: "", candidateEmail: candidate, claims: [], decisionTimeout };
  const handle = await tasks.trigger("screen-candidate", payload, { tags: [`call_${callId}`] });
  const w = await waitingFor(handle.id, 60_000);
  return { runId: handle.id, candidate, tokenId: w.decisionTokenId };
}

test("approve, then the page shows the approval and the run ends with it", async ({ page }) => {
  const { runId, tokenId } = await startWaitingRun();
  await page.goto(`/decide/${tokenId}`);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Decision already made: Approved")).toBeVisible();
  expect((await finished(runId)).output.decision).toBe("approve");
});

test("reject once with a reason, then the page shows the decision and the candidate gets one email with the reason", async ({ page }) => {
  const { runId, candidate, tokenId } = await startWaitingRun();
  await page.goto(`/decide/${tokenId}`);
  await page.getByLabel("Reason").fill("We need more backend work.");
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Decision already made: Rejected")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /Approve|Reject/ })).toHaveCount(0);
  const run = await finished(runId);
  expect(run.output.decision).toBe("reject");
  const mail = await email(run.output.candidateEmailId);
  expect(mail.to).toEqual([candidate]);
  expect(mail.html).toContain("Note from the hiring manager: We need more backend work.");
  await sleep(10_000);
  expect(await emailsTo(candidate)).toHaveLength(1);
});

test("an expired decision ends the run with no candidate email, and the page says so", async ({ page }) => {
  const { runId, candidate, tokenId } = await startWaitingRun("10s");
  expect((await finished(runId)).output).toMatchObject({ decision: "expired", candidateEmailId: null });
  expect(await emailsTo(candidate)).toHaveLength(0);
  await page.goto(`/decide/${tokenId}`);
  await expect(page.getByText("This decision has expired.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
});
