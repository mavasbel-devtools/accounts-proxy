// E2E: the quota mismatch warning runs in a child process under the e2e coverage preload, covering the non-quota
// error guard and the missing/zero advert branches beside the positive mismatch.
import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../../..");
const pkgRoot = resolve(import.meta.dir, "../..");
const preload = resolve(root, "scripts/gate/e2e-coverage-preload.ts");
const CHILD = `
import { QuotaExhaustedError, UpstreamError } from "@accounts-proxy/core/domain/errors.ts";
import { mismatchWarning } from "@accounts-proxy/provider-antigravity/domain/quota-mismatch.ts";
const quota = new QuotaExhaustedError("antigravity", "quota", "60");
const other = new UpstreamError("antigravity", 500, "boom");
console.log(JSON.stringify([
  mismatchWarning("m", "p", other, { remainingFraction: 0.75, resetTime: "r" }),
  mismatchWarning("m", "p", quota, undefined),
  mismatchWarning("m", "p", quota, { remainingFraction: 0, resetTime: "r" }),
  mismatchWarning("m", "p", quota, { remainingFraction: 0.75, resetTime: "r" }),
]));
`;

describe("quota mismatch warning", () => {
  test("non-quota errors and missing or zero adverts warn nothing; a positive advert warns", async () => {
    const child = Bun.spawn([process.execPath, "--preload", preload, "-e", CHILD], { cwd: pkgRoot, env: process.env, stdout: "pipe", stderr: "pipe" });
    const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    expect(stderr).toBe("");
    expect(exit).toBe(0);
    const warnings = JSON.parse(stdout) as (string | null)[];
    expect(warnings[0]).toBeNull();
    expect(warnings[1]).toBeNull();
    expect(warnings[2]).toBeNull();
    expect(warnings[3]).toContain("while the advertised quota is 75%");
  });
});
