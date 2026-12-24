import { describe, expect, test } from "bun:test";
import { homedir } from "node:os";
import { isolatedEnv } from "@accounts-proxy/scripts/recon/sandbox/bwrap.ts";
import { buildProbeArgv, probeIsolation, type ProbeRunResult } from "@accounts-proxy/scripts/recon/sandbox/probe.ts";
import type { SandboxSpec } from "@accounts-proxy/scripts/recon/sandbox/types.ts";

function spec(): SandboxSpec {
  return {
    profileHome: "/Users/op/recon/profiles/x/home",
    hostname: "sandbox-abc",
    workdir: "/Users/op/recon/runs/x/work",
    systemBinds: ["/usr"],
    readonlyBinds: [{ source: "/Applications/Antigravity.app", target: "/clients/antigravity" }],
    writableBinds: [],
    tmpfs: ["/tmp"],
    env: isolatedEnv("http://127.0.0.1:8080"),
    command: ["/usr/bin/true"],
  };
}

function result(overrides: Partial<ProbeRunResult> = {}): ProbeRunResult {
  return { status: 0, stdout: "", stderr: "", ...overrides };
}

describe("isolation probe", () => {
  test("passes when the probe exits 0 with no LEAK lines", () => {
    const seen: string[][] = [];
    const probe = probeIsolation(spec(), ["/Users/op/.gemini"], "machine-1", [], "darwin", (argv) => {
      seen.push([...argv]);
      return result({ stdout: "ok\n" });
    });
    expect(probe).toEqual({ ok: true, leaks: [] });
    expect(seen[0]?.[0]).toBe("sandbox-exec");
    expect(seen[0]?.join("\n")).toContain("sandbox-abc");
  });

  test("reports every LEAK line even when the process exits 0", () => {
    const probe = probeIsolation(spec(), [], "machine-1", ["FORBIDDEN:/tmp/X0"], "darwin", () =>
      result({ stdout: "LEAK exists /Users/op/.gemini\nLEAK account root\n", stderr: "" }),
    );
    expect(probe.ok).toBe(false);
    expect(probe.leaks).toEqual(["LEAK exists /Users/op/.gemini", "LEAK account root"]);
  });

  test("reports failure when the probe exits non-zero without leak text", () => {
    const probe = probeIsolation(spec(), [], "machine-1", [], "linux", () => result({ status: 1, stderr: "boom\n" }));
    expect(probe).toEqual({ ok: false, leaks: [] });
  });

  test("buildProbeArgv passes platform, hostname, machine id, guards and forbidden paths in order", () => {
    const argv = buildProbeArgv(spec(), ["/guard-a", "/guard-b"], "machine-9", ["FORBIDDEN:/tmp/X1"], "linux");
    expect(argv[0]).toBe("bwrap");
    const start = argv.indexOf("probe");
    expect(argv.slice(start, start + 8)).toEqual([
      "probe",
      "linux",
      homedir(),
      "sandbox-abc",
      "machine-9",
      "/guard-a",
      "/guard-b",
      "FORBIDDEN:/tmp/X1",
    ]);
    expect(argv.join(" ")).not.toContain("/private/tmp");
  });
});
