![2026-12-23-11-29-antigravity-2-42-recording-security-remediation](2026-12-23-11-29-antigravity-2-42-recording-security-remediation.drawio.svg)

# Security remediation plan: macOS isolation controls

## Vulnerability treatment
| Threat/CVE | Exposure | Control | Exploit regression | Residual risk |
|---|---|---|---|---|
| Unisolated client reads host credentials | New macOS launch path | `sandbox-exec` deny host home/guard paths; profile-only writes; probe/guard | `RECORD-N1`, abuse suite | OS-level bypass |
| Capture contains secrets | Capture write | Manifest redaction before write; refusal; checksum | `RECORD-3`, tamper negative | New secret pattern |
| Unmeasured provider edit | Provider sync | Measured-only capture rule; unknown blocks step | `SYNC-N2` | None accepted for unmeasured fact |

## Asset and exposure evidence
| Asset/version/environment | Trust boundary/entry point | Vulnerable behavior or advisory | Reachability/preconditions | Evidence and severity basis | Authorized test boundary |
|---|---|---|---|---|---|
| macOS host home | sandboxed client process | Host home accessible if sandbox profile is wrong | Local client process | Probe/guard evidence in plan scratch | Run-owned sentinel only; never read real credentials |
| Capture docs | MITM write path | Secret if redaction fails | Captured upstream request | Redaction scan and synthetic token test | Synthetic secret tokens only |

## Treatment and containment assignments
| Exposure | Immediate containment | Permanent control/patch | Writable policy/code paths | Treatment owner | Delivery-plan Step contract |
|---|---|---|---|---|---|
| Host home read | Abort run if probe/guard fails | macOS sandbox adapter + probe | `.../scripts/recon/sandbox/`, `.../scripts/recon/workflows/` | Builder | Step 2.1–2.3 |
| Capture secret write | Refuse capture write on hit | Redaction gate + checksum | `.../scripts/recon/mitm/`, `.../docs/reference/` | Main | Step 3.2 |
| Provider drift | No edit from unknown | Measured-only profile rule | `.../packages/provider-antigravity/src/` | Builder | Step 4.1 |

## Abuse and legitimate-use pairs
| Control boundary | Attacker stimulus/preconditions | Expected denial/status/state | Authorized positive counterpart | Test command/report | Bypass/dependency-failure variant |
|---|---|---|---|---|---|
| Host home read | Sandboxed child reads host sentinel | Denied, zero bytes, probe abort | Profile-home read succeeds | live probe + unit/component suites | Probe failure aborts before spawn |
| Capture integrity | Alter measurement bytes | `shasum` nonzero, no handoff | Unchanged capture verifies `OK` | `shasum -a 256 -c` | Missing sidecar fails |
| Provider shape | Wrong UA/malformed replay | Documented error, no successful answer | Measured client replay succeeds | e2e replay suite | Missing server/replay fails closed |

## Residual-risk acceptance
| Remaining exposure | Why not eliminated | Compensating control/evidence | Accountable acceptance authority | Decision/expiry | Reassessment trigger |
|---|---|---|---|---|---|
| OS sandbox unknown bypass | OS security boundary | Probe + guard + minimal profile; no host credentials read by design | Operator | Accepted for bounded local run; review after 2.42 capture | Sandbox or app update |
| Novel secret shape | Infinite possible payloads | Manifest rules + scan + refusal | Operator | Review at capture review | New capture or secret report |

## Contained rollback options
| Candidate rollback artifact/policy | Reopens original exploit? evidence | Required containment retained | Main-session command | Credential/data compatibility limit | Post-rollback abuse proof |
|---|---|---|---|---|---|
| Revert macOS adapter commit | Yes for macOS path; Linux unaffected | Keep old bwrap path; disable macOS record command | `git revert <commit>` in worktree, then `bun run verify` | Capture stays read-only | Probe negative test restores failure |
| Disable record command | No new isolation bypass if disabled | Keep Linux path | Remove/disable command; verify help | None | Probe/security tests pass |

## Exposure closure checks
| Check | Project command to complete | Expected binary result |
|---|---|---|
| Exploit/control regression | `bun scripts/recon/cli.ts isolation` and targeted security tests | exit 0; host read denied; unauthorized effects 0 |
| Exposure and access | probe/guard and redaction/checksum checks | exit 0; unresolved exposures 0 |
| Legitimate behavior | recon unit/component and provider replay suites | exit 0; failures 0 |

## Required diagrams
![2026-12-23-11-29-antigravity-2-42-recording-security-remediation](2026-12-23-11-29-antigravity-2-42-recording-security-remediation.drawio.svg)

![2026-12-23-11-29-antigravity-2-42-recording-security-remediation-sequence-legitimate-record](2026-12-23-11-29-antigravity-2-42-recording-security-remediation-sequence-legitimate-record.drawio.svg)

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-security-remediation.drawio | context | Context: macOS isolation controls | none | top |
| 2026-12-23-11-29-antigravity-2-42-recording-security-remediation-sequence-legitimate-record.drawio | sequence | Sequence: legitimate isolated recording | security remediation | section Required diagrams |
