"use client";

import Vapi from "@vapi-ai/web";
import { useRef, useState } from "react";

type Phase = "idle" | "connecting" | "live" | "ended" | "error";

export function CallForm() {
  const [githubUsername, setGithubUsername] = useState("");
  const [candidateEmail, setCandidateEmail] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [callId, setCallId] = useState<string | null>(null);
  const vapiRef = useRef<Vapi | null>(null);
  const ready = githubUsername.trim() !== "" && candidateEmail.trim() !== "";

  async function start() {
    const vapi = new Vapi(process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY!);
    vapiRef.current = vapi;
    vapi.on("call-start", () => setPhase("live"));
    vapi.on("call-end", () => setPhase("ended"));
    vapi.on("error", () => setPhase((p) => (p === "connecting" ? "error" : p)));
    setPhase("connecting");
    const call = await vapi.start(process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID!, {
      variableValues: { githubUsername: githubUsername.trim(), candidateEmail: candidateEmail.trim() },
    });
    setCallId(call?.id ?? null);
  }

  if (phase === "live" || phase === "connecting") {
    return (
      <div className="card">
        <p role="status" className="status">
          <span className="live-dot" aria-hidden="true" />
          {phase === "live" ? "Call in progress" : "Connecting..."}
        </p>
        <p className="text">Talk to the assistant through your microphone. It asks five questions and hangs up after the last answer, or at 5 minutes.</p>
        <div>
          <button type="button" className="btn-secondary" onClick={() => vapiRef.current?.end()}>End call</button>
        </div>
      </div>
    );
  }

  if (phase === "ended") {
    return (
      <div className="card">
        <p role="status" className="status">Call ended. Thanks!</p>
        <p className="text">The hiring team will email you.</p>
        {callId && (
          <p className="hint">
            Call reference: <span data-testid="call-id">{callId}</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <div className="field">
        <label htmlFor="githubUsername">GitHub username</label>
        <input id="githubUsername" name="githubUsername" value={githubUsername} onChange={(e) => setGithubUsername(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="candidateEmail">Email</label>
        <input id="candidateEmail" name="candidateEmail" type="email" placeholder="you@example.com" value={candidateEmail} onChange={(e) => setCandidateEmail(e.target.value)} />
      </div>
      <p className="text row" style={{ gap: 8, fontSize: 15 }}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5A6672" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        The call ends by itself after 5 minutes.
      </p>
      {phase === "error" && <p role="alert" className="text">The call could not start. Check your microphone and try again.</p>}
      <div className="row">
        <button type="submit" className="btn" disabled={!ready}>Start screening call</button>
        {!ready && <span className="hint">Fill in both fields to start.</span>}
      </div>
    </form>
  );
}
