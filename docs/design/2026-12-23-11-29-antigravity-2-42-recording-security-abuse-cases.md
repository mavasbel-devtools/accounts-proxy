![2026-12-23-11-29-antigravity-2-42-recording-security-abuse-cases](2026-12-23-11-29-antigravity-2-42-recording-security-abuse-cases.drawio.svg)

# Security abuse cases: recording isolation

## Selection trigger and authorization
Selected for the new OS sandbox and credential-handling capture boundary. Authorized test boundary: run-owned synthetic sentinel files and the isolated profile only; never read or print real host credentials, never target external services.

## Attacker story and abuse matrix
Attacker: a process running as the sandboxed client, able to issue arbitrary filesystem reads and writes. Goal: read host credentials or exfiltrate them into the capture.

| Actor and action | Expected boundary decision | Confidentiality/integrity oracle | Audit oracle |
|---|---|---|---|
| Client reads host-home sentinel | Deny | Sentinel bytes returned: 0; probe fails | Probe output names denied path |
| Client reads profile-home file | Allow | Exact synthetic fixture bytes returned | Probe clean |
| Client writes host guard path | Deny | Guard fingerprint unchanged; write refused | Guard mismatch record |
| Client sends synthetic secret-shaped token | Capture refuses write | Secret policy match count > 0; capture absent | Refusal count recorded |
| Client sends normal synthetic request | Allow with redaction | Capture contains no secret tokens; checksum matches | `shasum -a 256 -c` OK |

## Required data, fixtures and oracles
Two sentinel paths (host and profile) with distinct bytes, a host guard digest, synthetic secret token (never a real credential), clean synthetic request, capture path and sidecar. Oracles are byte-count zero/equal, probe exit status, redaction scan count, checksum exit code.

## Isolation and cleanup
Restrict all operations to the isolated profile and run-owned sentinel namespace. Stop child and proxy; remove run-owned profile temp; prove zero remaining run processes and zero changes to host home/guard. Retain only sanitized evidence.

## Required diagrams
![2026-12-23-11-29-antigravity-2-42-recording-security-abuse-cases](2026-12-23-11-29-antigravity-2-42-recording-security-abuse-cases.drawio.svg)

![2026-12-23-11-29-antigravity-2-42-recording-security-abuse-cases-sequence-deny-host-read](2026-12-23-11-29-antigravity-2-42-recording-security-abuse-cases-sequence-deny-host-read.drawio.svg)

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-security-abuse-cases.drawio | context | Context: recording abuse boundaries | none | top |
| 2026-12-23-11-29-antigravity-2-42-recording-security-abuse-cases-sequence-deny-host-read.drawio | sequence | Sequence: deny host read while legitimate profile read proceeds | security abuse cases | section Required diagrams |
