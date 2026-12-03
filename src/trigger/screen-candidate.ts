import { logger, metadata, schemaTask, wait } from "@trigger.dev/sdk";
import { z } from "zod";
import { Claim } from "../lib/call-report";
import { sendEmail } from "../lib/email";
import { isValidUsername, listPublicRepos } from "../lib/github";
import { candidateEmail, managerEmail, type Decision, type Report } from "../lib/report";
import { failedClaim } from "../lib/verdict";
import { checkClaim } from "./check-claim";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env var ${name}`);
  return value;
}

export async function buildReport(username: string, claims: Claim[], tag: string): Promise<Report> {
  const empty = { username, profileUrl: null, repoCount: 0, claims: [] };
  if (!username) return { ...empty, skipReason: "The candidate did not enter a GitHub username." };
  const repos = isValidUsername(username) ? await listPublicRepos(username) : null;
  if (repos === null) return { ...empty, skipReason: `GitHub has no user named "${username}".` };
  const base = { username, profileUrl: `https://github.com/${username}`, repoCount: repos.length };
  if (repos.length === 0) return { ...base, claims: [], skipReason: `${username} has no public repos.` };
  if (claims.length === 0) return { ...base, claims: [], skipReason: "The call gave no project claims to check." };
  const batch = await checkClaim.batchTriggerAndWait(
    claims.map((claim) => ({ payload: { username, claim, repos }, options: { tags: [tag] } })),
  );
  const checked = batch.runs.map((run, i) => (run.ok ? run.output : failedClaim(claims[i])));
  return { ...base, claims: checked, skipReason: null };
}

export const screenCandidate = schemaTask({
  id: "screen-candidate",
  schema: z.object({
    callId: z.string(),
    githubUsername: z.string(),
    candidateEmail: z.string(),
    claims: z.array(Claim),
    // Only tests set this. The webhook path always uses 24 hours.
    decisionTimeout: z.string().default("24h"),
  }),
  maxDuration: 900,
  run: async ({ callId, githubUsername, candidateEmail: candidateAddress, claims, decisionTimeout }) => {
    const tag = `call_${callId}`;
    const report = await buildReport(githubUsername, claims, tag);
    metadata.set("report", report);

    const token = await wait.createToken({ timeout: decisionTimeout, idempotencyKey: `decision-${callId}`, tags: [tag] });
    const managerEmailId = await sendEmail({
      to: env("HIRING_MANAGER_EMAIL"),
      ...managerEmail(report, `${env("APP_URL")}/decide/${token.id}`),
      idempotencyKey: `report-${callId}`,
    });
    metadata.set("managerEmailId", managerEmailId);
    metadata.set("decisionTokenId", token.id);

    const result = await wait.forToken<Decision>(token);
    if (!result.ok) {
      logger.info("Decision expired");
      return { report, managerEmailId, decision: "expired" as const, candidateEmailId: null };
    }
    const candidateEmailId = candidateAddress
      ? await sendEmail({
          to: candidateAddress,
          ...candidateEmail(result.output, report, env("BOOKING_URL")),
          idempotencyKey: `candidate-${callId}`,
        })
      : null;
    return { report, managerEmailId, decision: result.output.decision, candidateEmailId };
  },
});
