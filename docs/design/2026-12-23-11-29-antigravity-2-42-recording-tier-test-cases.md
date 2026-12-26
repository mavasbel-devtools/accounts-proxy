![2026-12-23-11-29-antigravity-2-42-recording-tier-test-cases](2026-12-23-11-29-antigravity-2-42-recording-tier-test-cases.drawio.svg)

# Tier test cases: macOS recording and provider sync

## Unit test cases
| Case | Unit boundary | Positive / negative oracle |
|---|---|---|
| macOS sandbox profile | `scripts/recon/sandbox/` pure builder | Profile contains deny-by-default host rules, allow profile home/app bundle, guard paths; unsupported platform returns explicit error |
| Client discovery | `scripts/recon/clients.ts` | `/Applications/Antigravity.app` and `agy` resolve with version fields; missing path fails before launch |
| `RECORD-N1` | Sandbox profile/guard | Read of host home or guarded path is refused; probe returns non-clean and aborts |
| Profile-boundary token | Provider constants parsing | Missing measured field stays absent/unknown; no speculative default |

## Component test cases
| Case | Ports with fakes | Interaction oracle |
|---|---|---|
| `RECORD-1` isolation preflight | fake process runner, fake filesystem guard | Probe called inside sandbox before client spawn; failed probe produces zero client spawns |
| `RECORD-2` lifecycle | fake process, fake clock | Launch, readiness, stop and guard check occur in order; timeout leaves no child process |
| `RECORD-N2` login failure | fake process/capture | Missing callback or callback timeout leaves capture absent and profile intact |
| `RECORD-3` capture gate | fake capture store, checksum reader | Redaction hit, missing file or bad sidecar blocks provider handoff |
| `SYNC-1` profile application | fake upstream replay | Measured headers/schema accepted; wrong UA/malformed replay rejected with the defined error |

## Live test cases
Run on the real installed Antigravity 2.42.0 in the isolated macOS profile with the operator's interactive login. The live tier proves the real sandbox/app/MITM boundary; it never substitutes a fake for a failed live path. Missing authorization or login blocks the case.

## E2E use cases
![2026-12-23-11-29-antigravity-2-42-recording-tier-test-cases-sequence-e2e](2026-12-23-11-29-antigravity-2-42-recording-tier-test-cases-sequence-e2e.drawio.svg)

E2E uses the real composition root and replay upstreams. Positive: a replayed model-list and turn match the verified 2.42.0 capture or fail with the documented error. Negative companions cover wrong UA, malformed body/schema, missing capture and disabled provider.

## Project-command bindings (unbound at planning)
Commands are unbound until the plan's worktree binds them: unit/component/e2e gate commands, live capture command, granularity command, diagram gate and cleanup checks. Each binding records absolute working directory, selector, report path and expected exit 0; missing bindings block completion.

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-tier-test-cases.drawio | architecture | Architecture: recording test boundary | none | top |
| 2026-12-23-11-29-antigravity-2-42-recording-tier-test-cases-sequence-e2e.drawio | sequence | Sequence: e2e replay of measured profile | tier test cases | section E2E use cases |
