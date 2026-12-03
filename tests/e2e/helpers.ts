import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { runs } from "@trigger.dev/sdk";
import { Resend } from "resend";
import type { Claim } from "../../src/lib/call-report";
import type { Report } from "../../src/lib/report";

export const SUBSCRIBER_TASK = "vapi-end-of-call";
export const CANT = "Can't verify from public GitHub";

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} in .env`);
  return value;
}

// The app sends with a send-only key. Reading emails back needs a full-access key, used only here.
const resend = new Resend(env("RESEND_TEST_API_KEY"));
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, timeoutMs = 120_000): Promise<T> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await fn();
    if (value) return value as T;
    await sleep(2_000);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

export const candidateAddress = (callId: string) => `delivered+candidate-${callId.slice(0, 8)}@resend.dev`;

export function fakeCall(opts: { githubUsername: string; claims: Claim[]; type?: string; callId?: string }) {
  const callId = opts.callId ?? randomUUID();
  const event = JSON.parse(readFileSync("tests/fixtures/end-of-call-report.json", "utf8"));
  event.message.type = opts.type ?? "end-of-call-report";
  event.message.call.id = callId;
  event.message.artifact.variableValues = { githubUsername: opts.githubUsername, candidateEmail: candidateAddress(callId) };
  const key = Object.keys(event.message.artifact.structuredOutputs)[0];
  event.message.artifact.structuredOutputs[key].result = opts.claims;
  return { callId, candidateEmail: candidateAddress(callId), tag: `call_${callId}`, body: JSON.stringify(event) };
}

export function postSigned(body: string, secret = env("VAPI_WEBHOOK_SECRET"), url = env("TRIGGER_WEBHOOK_URL")) {
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  return fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-vapi-signature": signature }, body });
}

export async function runsTagged(taskIdentifier: string, tag: string) {
  return (await runs.list({ taskIdentifier, tag })).data;
}

export const screenRunId = (callId: string) =>
  until("screen-candidate run", async () => (await runsTagged("screen-candidate", `call_${callId}`))[0]?.id, 90_000);

export type Waiting = { report: Report; managerEmailId: string; decisionTokenId: string };

// Resolves when the report email is sent and the run waits for the decision.
export const waitingFor = (runId: string, timeoutMs = 300_000) =>
  until<Waiting>(
    "report email and decision token",
    async () => {
      const run = await runs.retrieve(runId);
      if (run.status === "FAILED" || run.status === "CRASHED") throw new Error(`Run ${runId} ${run.status}`);
      const m = run.metadata as Partial<Waiting> | undefined;
      return m?.managerEmailId && m.decisionTokenId && m.report ? (m as Waiting) : undefined;
    },
    timeoutMs,
  );

export const finished = (runId: string, timeoutMs = 120_000) =>
  until(`run ${runId} to finish`, async () => {
    const run = await runs.retrieve(runId);
    return run.isCompleted ? run : undefined;
  }, timeoutMs);

export const email = (id: string) =>
  until(`email ${id}`, async () => {
    const { data, error } = await resend.emails.get(id);
    if (error && error.name !== "not_found") throw new Error(`Resend: ${error.message}`);
    return data ?? undefined;
  }, 30_000);

export async function emailsTo(address: string) {
  const { data, error } = await resend.emails.list({ limit: 100 });
  if (error) throw new Error(`Resend: ${error.message}`); // never read an error as "no emails"
  return (data?.data ?? []).filter((e) => e.to.includes(address));
}

export const sentenceCount = (text: string) => text.trim().split(/(?<=[.!?])\s+/).filter(Boolean).length;
