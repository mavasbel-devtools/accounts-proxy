// E2E: the reverse stream alias runs in a child process under the e2e coverage preload and holds tiny chunks that
// are shorter than the hold window (nothing can be emitted yet), then flushes the restored namespace.
import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../../..");
const pkgRoot = resolve(import.meta.dir, "../..");
const preload = resolve(root, "scripts/gate/e2e-coverage-preload.ts");
const CHILD = `
import { flushReverseBuffer, reverseStreamChunk } from "@accounts-proxy/provider-antigravity/domain/namespace-alias.ts";
const first = reverseStreamChunk("", "ab");
const second = reverseStreamChunk(first.buffer, "cd");
console.log(JSON.stringify([first, second, flushReverseBuffer("x tools.agy.session_move")]));
`;

describe("namespace alias streaming", () => {
  test("a chunk shorter than the hold window accumulates in the buffer, then flushes restored", async () => {
    const child = Bun.spawn([process.execPath, "--preload", preload, "-e", CHILD], { cwd: pkgRoot, env: process.env, stdout: "pipe", stderr: "pipe" });
    const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    expect(stderr).toBe("");
    expect(exit).toBe(0);
    expect(JSON.parse(stdout)).toEqual([
      { emit: "", buffer: "ab" },
      { emit: "", buffer: "abcd" },
      "x tools.opencode.session_move",
    ]);
  });
});
