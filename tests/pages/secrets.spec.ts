import { expect, test } from "@playwright/test";

const SECRET_NAMES = ["TRIGGER_SECRET_KEY", "VAPI_PRIVATE_KEY", "GITHUB_TOKEN", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "VAPI_WEBHOOK_SECRET"];

test("PG4 no secret value reaches the browser from either page", async ({ page, request, baseURL }) => {
  const secrets = SECRET_NAMES.map((n) => process.env[n]).filter((v): v is string => !!v && v.length > 8);
  expect(secrets.length).toBe(SECRET_NAMES.length);
  const bodies: string[] = [];
  page.on("response", async (res) => {
    if (res.url().startsWith(baseURL!)) bodies.push(await res.text().catch(() => ""));
  });
  for (const path of ["/", "/decide/waitpoint_doesnotexist"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    bodies.push(await (await request.get(path)).text());
  }
  // Compare as booleans, so a failure never prints a secret.
  for (const secret of secrets) expect(bodies.some((body) => body.includes(secret))).toBe(false);
});
