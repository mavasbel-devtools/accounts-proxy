import { describe, expect, test } from "bun:test";
import {
  macSandboxSpec,
  rewriteMacPath,
  sandboxSpecForPlatform,
} from "@accounts-proxy/scripts/recon/sandbox/mac-spec.ts";
import { isolatedEnv } from "@accounts-proxy/scripts/recon/sandbox/bwrap.ts";
import type { SandboxSpec } from "@accounts-proxy/scripts/recon/sandbox/types.ts";

function spec(overrides: Partial<SandboxSpec> = {}): SandboxSpec {
  return {
    profileHome: "/Users/op/recon/profiles/antigravity/home",
    hostname: "sandbox-1",
    workdir: "/Users/op/recon/runs/a/work",
    systemBinds: ["/usr"],
    readonlyBinds: [
      { source: "/Applications/Antigravity.app", target: "/clients/antigravity" },
      { source: "/Users/op/recon/ca.pem", target: "/recon-ca.pem" },
      { source: "/Users/op/recon/bin", target: "/recon-bin" },
    ],
    writableBinds: [],
    tmpfs: ["/tmp"],
    env: isolatedEnv("http://127.0.0.1:8080"),
    command: ["/clients/antigravity/antigravity-ide", "--user-data-dir=/home/recon/.antigravity/user-data"],
    ...overrides,
  };
}

describe("macOS spec translation", () => {
  test("rewrites the longest sandbox target first and leaves unmatched text alone", () => {
    const input = spec();
    expect(rewriteMacPath("/clients/antigravity/antigravity-ide", input)).toBe(
      "/Applications/Antigravity.app/antigravity-ide",
    );
    expect(rewriteMacPath("/recon-bin/xdg-open:/home/recon", input)).toBe(
      "/Users/op/recon/bin/xdg-open:/Users/op/recon/profiles/antigravity/home",
    );
    expect(rewriteMacPath("/tmp/keep", input)).toBe("/tmp/keep");
    // The profileHome target is longer than the `/home/recon` prefix, so it must replace first and not double-expand.
    expect(rewriteMacPath("/home/recon", input)).toBe("/Users/op/recon/profiles/antigravity/home");
  });

  test("macSandboxSpec rewrites every command argument and environment value", () => {
    const mapped = macSandboxSpec(spec());
    expect(mapped.command).toEqual([
      "/Applications/Antigravity.app/antigravity-ide",
      "--user-data-dir=/Users/op/recon/profiles/antigravity/home/.antigravity/user-data",
    ]);
    expect(mapped.env.HOME).toBe("/Users/op/recon/profiles/antigravity/home");
    expect(mapped.env.SSL_CERT_FILE).toBe("/Users/op/recon/ca.pem");
    expect(mapped.env.PATH?.startsWith("/Users/op/recon/bin:")).toBe(true);
    expect(mapped.env.RECON_OPEN_URL_FILE).toBe("/Users/op/recon/runs/a/work/open-url.log");
  });

  test("target paths only match complete standalone paths", () => {
    const input = spec();
    expect(rewriteMacPath("/Users/op/recon/worktrees/a/run", input)).toBe(
      "/Users/op/recon/worktrees/a/run",
    );
    expect(rewriteMacPath("/work/open-url.log", input)).toBe("/Users/op/recon/runs/a/work/open-url.log");
    const mapped = macSandboxSpec(input);
    expect(mapped.env.HOME).toBe("/Users/op/recon/profiles/antigravity/home");
    expect(mapped.env.SSL_CERT_FILE).toBe("/Users/op/recon/ca.pem");
  });

  test("empty targets are skipped and duplicate targets do not corrupt paths", () => {
    const input = spec({ readonlyBinds: [{ source: "/Users/op/root", target: "" }] });
    expect(rewriteMacPath("/home/recon/x", input)).toBe("/Users/op/recon/profiles/antigravity/home/x");
  });

  test("sandboxSpecForPlatform maps only darwin and returns the Linux spec unchanged", () => {
    const input = spec();
    expect(sandboxSpecForPlatform(input, "linux")).toBe(input);
    expect(sandboxSpecForPlatform(input, "darwin").command[0]).toBe(
      "/Applications/Antigravity.app/antigravity-ide",
    );
  });
});
