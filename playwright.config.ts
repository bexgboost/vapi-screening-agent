import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

// PORT picks another port when 3000 is taken. Playwright reuses any server already on the port, even another app's.
const port = process.env.PORT ?? "3000";

export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  timeout: 600_000,
  workers: 1,
  use: { baseURL: `http://localhost:${port}` },
  webServer: { command: `npm run dev -- -p ${port}`, url: `http://localhost:${port}`, reuseExistingServer: true },
});
