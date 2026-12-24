/**
 * Authoritative isolation proof: run a shell inside the sandbox before the client and assert the isolation contract
 * from the inside.
 *
 * The fingerprint comparison in run.ts is advisory (a live opencode session on the host writes to those directories
 * constantly); this probe is the part that cannot be fooled by host activity. It checks, in the sandbox:
 *  - no guarded real path exists, and its parent is not writable;
 *  - the operator's home is not mounted;
 *  - the account name, hostname and machine id are the profile's, not the operator's (where the sandbox can
 *    override them; macOS `sandbox-exec` cannot).
 */

import { spawnSync } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { buildSandboxArgv, sandboxLaunchEnv } from "@accounts-proxy/scripts/recon/sandbox/launch.ts";
import { macSandboxSpec } from "@accounts-proxy/scripts/recon/sandbox/mac-spec.ts";
import { buildSandboxExecArgv } from "@accounts-proxy/scripts/recon/sandbox/sandbox-exec.ts";
import type { SandboxSpec } from "@accounts-proxy/scripts/recon/sandbox/types.ts";

/** Shell program run inside the sandbox; `$1` platform, `$2` home, `$3` hostname, `$4` machine id, rest guarded paths. */
const PROBE_SCRIPT = `
platform=$1
host_home=$2
expected_hostname=$3
expected_machine_id=$4
shift 4
leak=0
for path do
  case "$path" in
    FORBIDDEN:*)
      # Paths that must simply not be visible (another display's socket). The directory they would live in is the
      # sandbox's own tmpfs, so its writability says nothing.
      path=\${path#FORBIDDEN:}
      if [ -e "$path" ]; then
        echo "LEAK exists $path"
        leak=1
      fi
      continue
      ;;
  esac
  if [ -e "$path" ]; then
    echo "LEAK exists $path"
    leak=1
  fi
  parent=$(dirname "$path")
  if [ -w "$parent" ]; then
    echo "LEAK writable-parent $parent"
    leak=1
  fi
done
if [ -e "$host_home" ]; then
  echo "LEAK host-home $host_home"
  leak=1
fi

if [ "$platform" = "linux" ]; then
  account=$(id -un 2>/dev/null)
  if [ "$account" != "recon" ]; then
    echo "LEAK account $account"
    leak=1
  fi

  host=$(hostname 2>/dev/null)
  if [ "$host" != "$expected_hostname" ]; then
    echo "LEAK hostname $host"
    leak=1
  fi

  machine=$(cat /etc/machine-id 2>/dev/null)
  if [ "$machine" != "$expected_machine_id" ]; then
    echo "LEAK machine-id $machine"
    leak=1
  fi
fi

ca=\${SSL_CERT_FILE:-/recon-ca.pem}
bundle=/etc/ssl/certs/ca-certificates.crt
if [ ! -f "$ca" ]; then
  echo "LEAK ca-missing $ca"
  leak=1
elif [ "$platform" = "linux" ] && [ -f "$bundle" ]; then
  ca_body=$(sed -n '2p' "$ca")
  if ! grep -qF "$ca_body" "$bundle"; then
    echo "LEAK ca-not-in-system-bundle"
    leak=1
  fi
fi

if [ ! -w "$HOME" ]; then
  echo "LEAK home-not-writable $HOME"
  leak=1
fi
exit $leak
`.trim();

/** Result of the in-sandbox probe. */
export interface IsolationProbe {
  readonly ok: boolean;
  readonly leaks: readonly string[];
}

/** The command result shape a probe runner returns; the default executes `argv` with `spawnSync`. */
export interface ProbeRunResult {
  readonly status: number | null;
  readonly stdout: string | number | Buffer | null;
  readonly stderr: string | number | Buffer | null;
}

/** Run one argv and return its status and streams. */
export type ProbeRunner = (argv: readonly string[]) => ProbeRunResult;

function spawnProbe(argv: readonly string[], spec: SandboxSpec, platform: NodeJS.Platform): ProbeRunResult {
  return spawnSync(argv[0]!, argv.slice(1), {
    encoding: "utf8",
    timeout: 30_000,
    env: sandboxLaunchEnv(spec, platform),
  });
}

/** Build the sandboxed probe argv; exported so component tests can inspect the platform-specific launch. */
export function buildProbeArgv(
  spec: SandboxSpec,
  guards: readonly string[],
  machineId: string,
  forbidden: readonly string[] = [],
  platform: NodeJS.Platform = process.platform,
): string[] {
  const command = [
    "/bin/sh",
    "-c",
    PROBE_SCRIPT,
    "probe",
    platform,
    homedir(),
    spec.hostname,
    machineId,
    ...guards,
    ...forbidden,
  ];
  const policy = { hostHome: homedir(), guarded: guards, tempDirs: [tmpdir()] };
  if (platform === "darwin") {
    // The probe arguments are already host paths; map the spec's command/env once and hand them to sandbox-exec.
    return buildSandboxExecArgv({ ...macSandboxSpec(spec), command }, policy);
  }
  return buildSandboxArgv({ ...spec, command }, policy, platform);
}

/** Run the probe with the same binds and environment as the client, but a shell instead of the client. */
export function probeIsolation(
  spec: SandboxSpec,
  guards: readonly string[],
  machineId: string,
  forbidden: readonly string[] = [],
  platform: NodeJS.Platform = process.platform,
  run?: ProbeRunner,
): IsolationProbe {
  const runner = run ?? ((argv: readonly string[]) => spawnProbe(argv, spec, platform));
  const result = runner(buildProbeArgv(spec, guards, machineId, forbidden, platform));
  const text = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const leaks = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("LEAK"));
  return { ok: result.status === 0 && leaks.length === 0, leaks };
}
