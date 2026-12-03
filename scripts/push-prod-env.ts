import { envvars } from "@trigger.dev/sdk";

const NAMES = ["ANTHROPIC_API_KEY", "GITHUB_TOKEN", "RESEND_API_KEY", "EMAIL_FROM", "HIRING_MANAGER_EMAIL", "BOOKING_URL", "APP_URL"];

if (!process.env.TRIGGER_SECRET_KEY?.startsWith("tr_prod_")) throw new Error("Run this with the prod secret key");
const variables = Object.fromEntries(
  NAMES.map((n) => {
    const v = process.env[n];
    if (!v) throw new Error(`Set ${n} in .env.prod`);
    return [n, v];
  }),
);
// Outside a task run, upload needs the project ref and the environment slug.
await envvars.upload(process.env.TRIGGER_PROJECT_REF!, "prod", { variables, override: true });
console.log(`Uploaded ${NAMES.length} variables to the prod environment`);
