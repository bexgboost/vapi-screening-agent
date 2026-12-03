import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sh = (cmd: string) => execSync(cmd, { encoding: "utf8", maxBuffer: 200 * 1024 * 1024 });

describe("repo hygiene", () => {
  it("H1 holds no brief, plan, research or note files, now or in history", () => {
    const names = sh("git log --all --name-only --format= && git ls-files").split("\n").filter(Boolean);
    expect(names.filter((n) => /(brief|plan|research|notes?|ammo|outline|dod|jack)/i.test(n))).toEqual([]);
  });

  it("H2 holds no key-shaped strings and no email address outside the test domains, now or in history", () => {
    const history = sh("git log --all -p --format= -- . ':(exclude)package-lock.json'");
    expect(history).not.toMatch(/sk-ant-[\w-]{10,}|tr_(dev|prod)_\w{10,}|re_[A-Za-z0-9]{20,}|ghp_\w{20,}|github_pat_\w{20,}/);
    const emails = new Set(history.match(/[\w.+-]+@[A-Za-z][\w-]*\.[A-Za-z][\w.-]*/g) ?? []);
    const allowed = /@(resend\.dev|example\.com|yourdomain\.com)$/;
    expect([...emails].filter((e) => !allowed.test(e))).toEqual([]);
  });

  it("H3 says the pages run on your own machine, keeps any Vercel deploy protected, and ships no hosting config", () => {
    const readme = readFileSync("README.md", "utf8");
    expect(readme).toContain("run on your own machine");
    expect(readme).toContain("Vercel Authentication");
    for (const f of ["vercel.json", "netlify.toml", "Dockerfile", "fly.toml"]) expect(existsSync(f)).toBe(false);
  });

  it("H4 uses no deprecated Trigger.dev option", () => {
    const src = sh("git ls-files src trigger.config.ts | xargs cat");
    expect(src).not.toMatch(/concurrencyLimit|@trigger\.dev\/sdk\/v3|handleError|\binit\s*:/);
  });
});
