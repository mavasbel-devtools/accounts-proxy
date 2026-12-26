![2026-12-23-11-29-antigravity-2-42-recording-security](2026-12-23-11-29-antigravity-2-42-recording-security.drawio.svg)

# Security threat model: macOS recording

## Threat-model trigger and boundary
Selected because this work adds an OS sandbox boundary, launches an application that receives operator login credentials, and writes captured traffic to the repository. Scope: recon CLI, macOS sandbox, installed Antigravity client, MITM proxy, capture store. Excluded: vendor backend security, host password/keychain theft outside the sandbox boundary.

## Assets and authority
| Asset | Owner | Confidentiality/integrity/availability need | Authorized actors | Trust boundary |
|---|---|---|---|---|
| Host home and Antigravity credentials | Operator | Confidentiality and integrity; no read/write by sandboxed client | Operator only | Host -> sandbox boundary |
| Isolated profile home | Recon run | Integrity and availability for the run | Recon process inside sandbox | Profile boundary |
| Capture artifact | Project docs | Integrity, redaction and reproducibility | Main session after redaction | MITM -> repo boundary |
| Installed app bundle | Operator | Read-only execution | Recon launch | App boundary |

## Attack paths and controls
| Threat | Preconditions/capability | Entry-to-asset path | Prevent/detect/respond control | Residual risk | Verification scenario |
|---|---|---|---|---|---|
| Host home read | Client code runs inside sandbox with file-read bug | Attempt `~/.claude` or host sentinel | `sandbox-exec` deny rules, probe, guard fingerprint; abort on failure | OS sandbox bypass zero-day | `RECORD-N1` |
| Secret exfiltration into capture | Upstream/client sends token in headers/body | Capture write path | Redaction manifest before write; refusal count; sidecar | Novel secret shape until rule added | `RECORD-3` |
| Profile escape by child | Child tries write guard path | Sandboxed process | Profile-only write allowlist; guard check before/after | Shared kernel sandbox limits | `RECORD-1` |
| Capture tampering | Later edit changes bytes | `measurement.json` | Separate SHA-256 sidecar; `shasum -c` gate | Local privileged attacker | `RECORD-N3` |

Controls fail closed: probe failure, redaction hit, guard mismatch or checksum failure stops the run and provider handoff.

## Required diagrams
![2026-12-23-11-29-antigravity-2-42-recording-security](2026-12-23-11-29-antigravity-2-42-recording-security.drawio.svg)

![2026-12-23-11-29-antigravity-2-42-recording-security-sequence-sandbox-escape](2026-12-23-11-29-antigravity-2-42-recording-security-sequence-sandbox-escape.drawio.svg)

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-security.drawio | context | Context: recording trust boundaries | none | top |
| 2026-12-23-11-29-antigravity-2-42-recording-security-sequence-sandbox-escape.drawio | sequence | Sequence: sandbox escape attempt blocked | security | section Required diagrams |
