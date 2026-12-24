import { describe, expect, test } from "bun:test";
import { buildBwrapArgv, isolatedEnv } from "@accounts-proxy/scripts/recon/sandbox/bwrap.ts";
import { adapterForPlatform, buildSandboxArgv, sandboxLaunchEnv } from "@accounts-proxy/scripts/recon/sandbox/launch.ts";
import { buildSandboxExecArgv, buildSandboxExecProfile } from "@accounts-proxy/scripts/recon/sandbox/sandbox-exec.ts";
import type { SandboxSpec } from "@accounts-proxy/scripts/recon/sandbox/types.ts";

function spec(overrides: Partial<SandboxSpec> = {}): SandboxSpec {
  return {
    profileHome: "/Users/operator/Library/Application Support/recon/profile/home",
    hostname: "sandbox-0123456789ab",
    workdir: "/Users/operator/Library/Application Support/recon/run/work",
    systemBinds: ["/usr", "/System"],
    readonlyBinds: [
      { source: "/Applications/Antigravity.app", target: "/clients/antigravity" },
      { source: "/Users/operator/Library/Application Support/recon/run/ca.pem", target: "/recon-ca.pem" },
    ],
    writableBinds: [{ source: "/Users/operator/Library/Application Support/recon/run/extra", target: "/tmp/extra" }],
    tmpfs: ["/tmp"],
    env: isolatedEnv("http://127.0.0.1:8080"),
    command: ["/usr/bin/true"],
    ...overrides,
  };
}

const policy = {
  hostHome: "/Users/operator",
  guarded: ["/Users/operator/.claude", "/Users/operator/.gemini", "/Users/operator/.codex"],
};

function lineIndex(profile: string, needle: string): number {
  return profile.split("\n").findIndex((line) => line.includes(needle));
}

describe("macOS sandbox-exec adapter", () => {
  test("selects bwrap on Linux and sandbox-exec on macOS", () => {
    expect(adapterForPlatform("linux")).toBe("bwrap");
    expect(adapterForPlatform("darwin")).toBe("sandbox-exec");
    expect(() => adapterForPlatform("win32")).toThrow(/unsupported sandbox platform: win32/);
  });

  test("the profile is deny-by-default and denies host home, every guard and tmpfs before allowing run paths", () => {
    const profile = buildSandboxExecProfile(spec(), policy);
    expect(profile).toContain("(deny default)");
    expect(profile).toContain('(deny file-read* file-write* (subpath "/Users/operator"))');
    expect(profile).toContain('(deny file-read* file-write* (subpath "/Users/operator/.claude"))');
    expect(profile).toContain('(deny file-read* file-write* (subpath "/Users/operator/.codex"))');
    expect(profile).toContain('(deny file-read* file-write* (subpath "/tmp"))');
    const deny = lineIndex(profile, '(deny file-read* file-write* (subpath "/Users/operator"))');
    const allowProfile = lineIndex(profile, '(allow file-read* (subpath "/Users/operator/Library/Application Support/recon/profile/home"))');
    const allowApp = lineIndex(profile, '(allow file-read* (subpath "/Applications/Antigravity.app"))');
    const allowWrite = lineIndex(profile, '(allow file-write* (subpath "/Users/operator/Library/Application Support/recon/profile/home"))');
    expect(deny).toBeGreaterThan(-1);
    expect(allowProfile).toBeGreaterThan(deny);
    expect(allowApp).toBeGreaterThan(deny);
    expect(allowWrite).toBeGreaterThan(deny);
  });

  test("the profile allows writes only to the profile, workdir, writable binds and /dev/null", () => {
    const profile = buildSandboxExecProfile(spec(), policy);
    const writes = profile
      .split("\n")
      .filter((line) => line.startsWith("(allow file-write*"));
    expect(writes).toEqual([
      '(allow file-write* (literal "/dev/null"))',
      '(allow file-write* (subpath "/Users/operator/Library/Application Support/recon/profile/home"))',
      '(allow file-write* (subpath "/Users/operator/Library/Application Support/recon/run/work"))',
      '(allow file-write* (subpath "/Users/operator/Library/Application Support/recon/run/extra"))',
    ]);
  });

  test("quotes paths in SBPL string literals", () => {
    const profile = buildSandboxExecProfile(
      spec({ workdir: '/tmp/a "quoted" \\ path' }),
      { hostHome: '/Users/op "x"', guarded: [] },
    );
    expect(profile).toContain('(deny file-read* file-write* (subpath "/Users/op \\"x\\""))');
    expect(profile).toContain('(subpath "/tmp/a \\"quoted\\" \\\\ path")');
  });

  test("the argv wraps the command with sandbox-exec -p profile --", () => {
    const argv = buildSandboxExecArgv(spec({ command: ["/bin/sh", "-c", "true"] }), policy);
    expect(argv[0]).toBe("sandbox-exec");
    expect(argv[1]).toBe("-p");
    expect(argv[2]).toBe(buildSandboxExecProfile(spec(), policy));
    expect(argv.slice(3)).toEqual(["--", "/bin/sh", "-c", "true"]);
  });

  test("buildSandboxArgv keeps the Linux bwrap argv unchanged", () => {
    const input = spec();
    expect(buildSandboxArgv(input, policy, "linux")).toEqual(buildBwrapArgv(input));
  });

  test("sandboxLaunchEnv gives sandbox-exec the mapped environment and bwrap only a minimal PATH", () => {
    const input = spec();
    expect(sandboxLaunchEnv(input, "linux")).toEqual({ PATH: "/usr/local/bin:/usr/bin:/bin" });
    expect(sandboxLaunchEnv(input, "darwin").HOME).toBe("/Users/operator/Library/Application Support/recon/profile/home");
    expect(sandboxLaunchEnv(input, "darwin").SSL_CERT_FILE).toBe(
      "/Users/operator/Library/Application Support/recon/run/ca.pem",
    );
  });

  test("buildSandboxArgv selects sandbox-exec on macOS and fails closed on other platforms", () => {
    const input = spec({ command: ["/bin/echo", "ok"] });
    expect(buildSandboxArgv(input, policy, "darwin")).toEqual(buildSandboxExecArgv(input, policy));
    expect(() => buildSandboxArgv(input, policy, "freebsd")).toThrow(/unsupported sandbox platform/);
  });
});
