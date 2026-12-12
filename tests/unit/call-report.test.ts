import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCallReport } from "../../src/lib/call-report";

const fixture = () => JSON.parse(readFileSync("tests/fixtures/end-of-call-report.json", "utf8"));
const claim = { kind: "language", project: "", subject: "Python", quote: "I mostly write Python." };

describe("parseCallReport", () => {
  it("P1 reads the call ID, the variables and the claims", () => {
    const event = fixture();
    const key = Object.keys(event.message.artifact.structuredOutputs)[0];
    event.message.artifact.structuredOutputs[key].result = [claim];
    expect(parseCallReport(event)).toEqual({
      callId: "00000000-0000-4000-8000-000000000000",
      githubUsername: "octo-example",
      candidateEmail: "candidate@example.com",
      claims: [claim],
    });
  });

  it("P3 drops a claim with an empty subject and keeps the others", () => {
    const event = fixture();
    const key = Object.keys(event.message.artifact.structuredOutputs)[0];
    event.message.artifact.structuredOutputs[key].result = [{ ...claim, subject: " " }, claim];
    expect(parseCallReport(event)?.claims).toEqual([claim]);
  });

  it("P2 returns no claims when the structured output is missing or malformed", () => {
    const missing = fixture();
    missing.message.artifact.structuredOutputs = {};
    expect(parseCallReport(missing)?.claims).toEqual([]);
    const malformed = fixture();
    const key = Object.keys(malformed.message.artifact.structuredOutputs)[0];
    malformed.message.artifact.structuredOutputs[key].result = "not a list";
    expect(parseCallReport(malformed)?.claims).toEqual([]);
  });

  it("P3 returns null for other event types and events with no call ID", () => {
    const other = fixture();
    other.message.type = "status-update";
    expect(parseCallReport(other)).toBeNull();
    const noCall = fixture();
    delete noCall.message.call;
    expect(parseCallReport(noCall)).toBeNull();
  });
});
