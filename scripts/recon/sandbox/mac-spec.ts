/**
 * Translate a Linux-shaped {@link SandboxSpec} into the host paths a `sandbox-exec` run must use.
 *
 * `sandbox-exec` cannot mount a profile at `/home/recon` or a client at `/clients/...`: it filters in-place. The
 * spec is still authored once by the caller, so this pure mapping rewrites every sandbox path in the command and
 * environment to its host source, leaving the bind list as the allow-list the SBPL profile is built from.
 */

import {
  HOME_IN_SANDBOX,
  WORK_IN_SANDBOX,
  type SandboxSpec,
} from "@accounts-proxy/scripts/recon/sandbox/types.ts";

/** A replacement pair; targets are sorted longest-first so a nested bind wins over its parent. */
function replacements(spec: SandboxSpec): { readonly target: string; readonly source: string }[] {
  const pairs = [
    { target: HOME_IN_SANDBOX, source: spec.profileHome },
    { target: WORK_IN_SANDBOX, source: spec.workdir },
    ...spec.readonlyBinds.map((bind) => ({ target: bind.target, source: bind.source })),
    ...spec.writableBinds.map((bind) => ({ target: bind.target, source: bind.source })),
  ];
  return pairs.sort((a, b) => b.target.length - a.target.length);
}

/** Rewrite every path inside one string using the longest matching sandbox target. */
export function rewriteMacPath(value: string, spec: SandboxSpec): string {
  let result = value;
  for (const { target, source } of replacements(spec)) {
    if (target === "") continue;
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // A target is a full path segment, never a prefix of a sibling name (`/work` must not match `/worktrees`).
    result = result.replace(new RegExp(`(?<![A-Za-z0-9._-])${escaped}(?![A-Za-z0-9._-])`, "g"), () => source);
  }
  return result;
}

/** The spec a macOS `sandbox-exec` launch actually runs: sandbox paths replaced by their host paths. */
export function macSandboxSpec(spec: SandboxSpec): SandboxSpec {
  return {
    ...spec,
    command: spec.command.map((arg) => rewriteMacPath(arg, spec)),
    env: Object.fromEntries(
      Object.entries(spec.env).map(([key, value]) => [key, rewriteMacPath(value, spec)]),
    ),
  };
}

/** Apply the platform mapping: Linux keeps the bwrap-shaped spec exactly; macOS rewrites its paths. */
export function sandboxSpecForPlatform(spec: SandboxSpec, platform: NodeJS.Platform = process.platform): SandboxSpec {
  return platform === "darwin" ? macSandboxSpec(spec) : spec;
}
