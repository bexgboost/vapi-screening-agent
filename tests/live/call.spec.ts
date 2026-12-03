import { test } from "@playwright/test";
import { botCall } from "./candidate-bot";

test("CALL a bot candidate talks through one whole call", async () => {
  const { callId, seconds } = await botCall({ email: "delivered+capture@resend.dev" });
  console.log(`Call ${callId} lasted ${seconds.toFixed(0)} s`);
});
