![2026-12-23-11-29-antigravity-2-42-recording-implementation-design](2026-12-23-11-29-antigravity-2-42-recording-implementation-design.drawio.svg)

# Implementation design: macOS recording and profile application

## Purpose
Define the implementation seams for macOS isolation and the measured provider update, so the builder can implement without inventing wire facts.

## Changed modules and writable paths
| Path | Change | Authority |
|---|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-antigravity-2-42-recording/scripts/recon/sandbox/` | Add macOS `sandbox-exec` adapter and platform-neutral launch contract; keep `bwrap` adapter | `RECORD-1`, `RECORD-N1` |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-antigravity-2-42-recording/scripts/recon/clients.ts` | Discover `/Applications/Antigravity.app` and `agy`; preserve existing client descriptors | `RECORD-2` |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-antigravity-2-42-recording/scripts/recon/workflows/` | Launch/stop/liveness and guard hooks for macOS | `RECORD-2` |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-antigravity-2-42-recording/packages/provider-antigravity/src/` | Apply only values supported by the verified 2.42.0 capture | `SYNC-1` |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-antigravity-2-42-recording/packages/provider-antigravity/tests/` | Unit/component/e2e replay and negative cases | `SYNC-1`, `SYNC-N1`, `SYNC-N2` |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/<capture>/` | Measurement, sidecar, sanitized evidence | `RECORD-3` |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/` | Design sync if measured facts change a contract | `SYNC-1` |

## Data contracts
- The capture artifact is JSON with top-level `version`, `capturedAt`, `client`, `platform`, `profile`, `modelList`, `turn`, and `unknowns`; each field carries `source` and `value` or an explicit `unknown` with verifier. It is written as `measurement.json`; its SHA-256 is in a separate `measurement.json.sha256`.
- Provider constants are pinned literals only; no runtime probing of the installed application. A missing measured field stays absent or `unknown` and blocks the dependent provider edit.
- Error handling is fail-closed: sandbox setup failure, guard mismatch, probe failure, missing capture, checksum mismatch, redaction hit or unsupported platform stops before the next side effect.

## Required diagrams
![2026-12-23-11-29-antigravity-2-42-recording-implementation-design-sequence-record-macos](2026-12-23-11-29-antigravity-2-42-recording-implementation-design-sequence-record-macos.drawio.svg)

![2026-12-23-11-29-antigravity-2-42-recording-implementation-design-sequence-apply-profile](2026-12-23-11-29-antigravity-2-42-recording-implementation-design-sequence-apply-profile.drawio.svg)

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-implementation-design.drawio | architecture | Architecture: macOS recording path | none | top |
| 2026-12-23-11-29-antigravity-2-42-recording-implementation-design-sequence-record-macos.drawio | sequence | Sequence: macOS sandboxed record | implementation design | section Required diagrams |
| 2026-12-23-11-29-antigravity-2-42-recording-implementation-design-sequence-apply-profile.drawio | sequence | Sequence: measured profile update | implementation design | section Required diagrams |
