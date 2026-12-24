/**
 * Pure macOS `sandbox-exec` adapter for the recon facility.
 *
 * Unlike bubblewrap, `sandbox-exec` filters file access in place: it cannot mount a profile at `/home/recon`, so
 * the caller launches the client with host paths. This module turns a {@link SandboxSpec} plus the host home and
 * guard paths into a deny-by-default SBPL profile and the `sandbox-exec` argv that applies it.
 */

import type { SandboxSpec } from "@accounts-proxy/scripts/recon/sandbox/types.ts";

/** Host facts the macOS profile must deny: the operator's home and every guarded state path. */
export interface MacSandboxPolicy {
  readonly hostHome: string;
  readonly guarded: readonly string[];
  /** Host temp dirs (the per-user one ignores `TMPDIR`), writable for Chromium's singleton socket. */
  readonly tempDirs?: readonly string[];
}

/** Escape a path for an SBPL string literal. */
function quote(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n")}"`;
}

/** One `(deny file-read* file-write* ...)` or `(allow file-read* ...)` line per path. */
function paths(rule: "allow" | "deny", operations: string, values: readonly string[]): string[] {
  return values.map((value) => `(${rule} ${operations} (subpath ${quote(value)}))`);
}

/** Build the macOS SBPL profile for one sandbox spec. */
export function buildSandboxExecProfile(spec: SandboxSpec, policy: MacSandboxPolicy): string {
  const lines: string[] = [
    "(version 1)",
    "(deny default)",
    // Process, IPC and network operations are shared; file access is filtered below.
    "(allow process*)",
    "(allow network*)",
    "(allow sysctl-read)",
    "(allow mach-lookup)",
    "(allow mach-register)",
    "(allow ipc-posix-shm)",
    "(allow iokit-open)",
    "(allow device*)",
    "(allow system-socket)",
    "(allow file-ioctl)",
    "(allow file-issue-extension)",
    "(allow signal)",
    "(allow pseudo-tty)",
    // Start with read access to the host, then carve out the operator's home, guards and private tmpfs paths.
    '(allow file-read* (subpath "/"))',
    '(allow file-write* (literal "/dev/null"))',
    ...paths("deny", "file-read* file-write*", [policy.hostHome, ...policy.guarded]),
    ...paths("deny", "file-read* file-write*", spec.tmpfs),
  ];
  // Re-allow the paths this run owns or reads deliberately. SBPL evaluates the last matching rule, so these
  // exceptions follow the host-home and guard denials.
  const readable = [
    spec.profileHome,
    spec.workdir,
    ...spec.systemBinds,
    ...spec.readonlyBinds.map((bind) => bind.source),
    ...spec.writableBinds.map((bind) => bind.source),
    ...(policy.tempDirs ?? []),
  ];
  lines.push(...paths("allow", "file-read*", readable));
  lines.push(...paths("allow", "file-write*", [spec.profileHome, spec.workdir, ...spec.writableBinds.map((bind) => bind.source)]));
  if (policy.tempDirs !== undefined) lines.push(...paths("allow", "file-write*", policy.tempDirs));
  return lines.join("\n");
}

/** Build `sandbox-exec` argv for one sandbox spec. */
export function buildSandboxExecArgv(spec: SandboxSpec, policy: MacSandboxPolicy): string[] {
  return ["sandbox-exec", "-p", buildSandboxExecProfile(spec, policy), "--", ...spec.command];
}
