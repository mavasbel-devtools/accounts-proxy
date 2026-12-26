![2026-12-23-11-29-antigravity-2-42-recording-reference-capture](2026-12-23-11-29-antigravity-2-42-recording-reference-capture.drawio.svg)

# Verifiable reference capture: Antigravity 2.42.0

## Capture trigger and identity
This capture answers: which wire facts does the installed Antigravity 2.42.0 client send for model-list and a turn on macOS, and what differs from the pinned 2.5.5/1.6.3 profile? Consumer: provider profile update design and AGENTS wire law. Source: local installation `/Applications/Antigravity.app` version 2.42.0 and its isolated run; retrieval date 2026-12-23; access method: reconstructed isolated recording plus static app inspection. Exclusions: vendor server internals and unmeasured fields remain unknown.

## Captured material and checksum
Store the raw sanitized measurement at `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-23-11-29-antigravity-2-42/measurement.json`; media type `application/json`; raw status measured; SHA-256 is recorded in the separate `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-23-11-29-antigravity-2-42/measurement.json.sha256` sidecar. Raw and derivative hashes are separate; omissions are listed in `unknowns`; an excerpt is never described as complete.

## Claim extraction
| Claim used | Exact excerpt or measurement | Source location | Version/applicability | Consumer section |
|---|---|---|---|---|
| Installed client version | `2.42.0`; language server CL `1047352452` | installed app metadata and `language_server -stamp` | 2.42.0, macOS arm64 | implementation design |
| Model-list request shape | captured request headers/body for model-list | `measurement.json` `modelList` | 2.42.0 isolated run | provider implementation step |
| Turn request/response schema | captured request and response shape | `measurement.json` `turn` | 2.42.0 isolated run | provider implementation step |
| Missing fact | explicit `unknown` plus verifier | `measurement.json` `unknowns` | 2.42.0 | blocks dependent sync step |

## Freshness and replacement
Source owner: operator/local installation. Refresh when Antigravity version or language-server CL changes, or when a new provider wire failure is observed. A later capture supersedes this one only with a new dated reference directory and sidecar; old bytes are preserved.

## Integrity gates
Bind the absolute path and sidecar; generate sidecar with `shasum -a 256 <measurement.json> > <measurement.json.sha256>`; compare with `shasum -a 256 -c <measurement.json.sha256>` → exit 0 and `OK`. Bind project docs lint and diagram gate on the claim consumers. Negative control: copy capture to scratch, alter only the copy while keeping sidecar, prove comparison exits nonzero; never alter authoritative capture.

## Required diagram
![2026-12-23-11-29-antigravity-2-42-recording-reference-capture](2026-12-23-11-29-antigravity-2-42-recording-reference-capture.drawio.svg)

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-reference-capture.drawio | flowchart | Flowchart: reference capture and integrity | none | top |
