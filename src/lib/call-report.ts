import type { Vapi } from "@vapi-ai/server-sdk";
import { z } from "zod";

export const CLAIMS_OUTPUT_NAME = "candidate_claims";

export const CLAIMS_DESCRIPTION =
  "Every claim the candidate made on the call about a project they built, a library or framework they used in a project, or a programming language they use. Include only what the candidate said, never the assistant's questions. Return an empty array when the candidate made no such claim.";

export const claimsJsonSchema: Vapi.JsonSchema = {
  type: "array",
  items: {
    type: "object",
    properties: {
      kind: {
        type: "string",
        enum: ["project", "library", "language"],
        description: "project: the candidate built a named project. library: a project uses a library or framework. language: the candidate or a project uses a programming language.",
      },
      project: {
        type: "string",
        description: "The project name as the candidate said it. Empty string when the claim is not about one project.",
      },
      subject: {
        type: "string",
        description: "For project: what the project does. For library: the library or framework name. For language: the language name.",
      },
      quote: { type: "string", description: "The candidate's own words for this claim, copied from the transcript." },
    },
    required: ["kind", "project", "subject", "quote"],
  },
};

export const Claim = z.object({
  kind: z.enum(["project", "library", "language"]),
  project: z.string(),
  subject: z.string(),
  quote: z.string(),
});
export type Claim = z.infer<typeof Claim>;

const ReportEvent = z.object({
  message: z.object({
    type: z.literal("end-of-call-report"),
    call: z.object({ id: z.string() }),
    artifact: z
      .object({
        variableValues: z.record(z.string(), z.unknown()).optional(),
        structuredOutputs: z.record(z.string(), z.object({ name: z.string(), result: z.unknown() })).optional(),
      })
      .optional(),
  }),
});

export type CallReport = { callId: string; githubUsername: string; candidateEmail: string; claims: Claim[] };

export function parseCallReport(event: unknown): CallReport | null {
  const parsed = ReportEvent.safeParse(event);
  if (!parsed.success) return null;
  const { call, artifact } = parsed.data.message;
  const vars = artifact?.variableValues ?? {};
  const output = Object.values(artifact?.structuredOutputs ?? {}).find((o) => o.name === CLAIMS_OUTPUT_NAME);
  const claims = z.array(Claim).safeParse(output?.result);
  return {
    callId: call.id,
    githubUsername: String(vars.githubUsername ?? "").trim(),
    candidateEmail: String(vars.candidateEmail ?? "").trim(),
    claims: claims.success ? claims.data.filter((c) => c.subject.trim() !== "") : [],
  };
}
