import { expect, test } from "@playwright/test";

test("the demo page shows the 5-minute notice and enables Start only when both fields are filled", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("It ends by itself after 5 minutes.")).toBeVisible();
  const start = page.getByRole("button", { name: "Start screening call" });
  await expect(start).toBeDisabled();
  await page.getByLabel("GitHub username").fill("octo-example");
  await expect(start).toBeDisabled();
  await page.getByLabel("Email").fill("candidate@example.com");
  await expect(start).toBeEnabled();
  await page.getByLabel("GitHub username").fill("");
  await expect(start).toBeDisabled();
});
