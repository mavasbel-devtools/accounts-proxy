/**
 * Platform-neutral sandbox launch boundary.
 *
 * Linux keeps the existing bubblewrap adapter; macOS uses `sandbox-exec`. Any other platform fails closed instead
 * of silently running a client unconfined.
 */

import { buildBwrapArgv } from "@accounts-proxy/scripts/recon/sandbox/bwrap.ts";
import { sandboxSpecForPlatform } from "@accounts-proxy/scripts/recon/sandbox/mac-spec.ts";
import { buildSandboxExecArgv, type MacSandboxPolicy } from "@accounts-proxy/scripts/recon/sandbox/sandbox-exec.ts";
import type { SandboxSpec } from "@accounts-proxy/scripts/recon/sandbox/types.ts";

/** The operating-system adapter selected for a run. */
export type SandboxAdapter = "bwrap" | "sandbox-exec";

/** Select the adapter for a Node.js platform name, failing closed for unsupported platforms. */
export function adapterForPlatform(platform: NodeJS.Platform = process.platform): SandboxAdapter {
  if (platform === "linux") return "bwrap";
  if (platform === "darwin") return "sandbox-exec";
  throw new Error(`unsupported sandbox platform: ${platform}`);
}

/** Build the launch argv for one sandbox spec on the requested platform. */
export function buildSandboxArgv(
  spec: SandboxSpec,
  policy: MacSandboxPolicy,
  platform: NodeJS.Platform = process.platform,
): string[] {
  const adapter = adapterForPlatform(platform);
  if (adapter === "bwrap") return buildBwrapArgv(spec);
  return buildSandboxExecArgv(sandboxSpecForPlatform(spec, platform), policy);
}

/**
 * The environment the spawned adapter process gets.
 *
 * bwrap receives only a minimal PATH and sets the client's environment through `--setenv`; `sandbox-exec` has no such
 * flags, so the client inherits the adapter process's environment directly and gets the mapped spec env.
 */
export function sandboxLaunchEnv(spec: SandboxSpec, platform: NodeJS.Platform = process.platform): Record<string, string> {
  const adapter = adapterForPlatform(platform);
  if (adapter === "bwrap") return { PATH: "/usr/local/bin:/usr/bin:/bin" };
  return { ...sandboxSpecForPlatform(spec, platform).env };
}
