import { expect, test } from "@playwright/test";

const SECRET_NAMES = ["TRIGGER_SECRET_KEY", "VAPI_PRIVATE_KEY", "GITHUB_TOKEN", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "VAPI_WEBHOOK_SECRET"];

test("PG4 no secret value reaches the browser from either page", async ({ page, request, baseURL }) => {
  const secrets = SECRET_NAMES.map((n) => process.env[n]).filter((v): v is string => !!v && v.length > 8);
  expect(secrets.length).toBe(SECRET_NAMES.length);
  for (const path of ["/", "/decide/waitpoint_doesnotexist"]) {
    const bodies: string[] = [];
    page.on("response", async (res) => {
      if (res.url().startsWith(baseURL!)) bodies.push(await res.text().catch(() => ""));
    });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const html = await (await request.get(path)).text();
    for (const body of [html, ...bodies]) {
      for (const secret of secrets) expect(body.includes(secret)).toBe(false);
    }
  }
});
