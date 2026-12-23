# Verifiable reference capture — antigravity account roster

## Capture trigger and identity

Originating question: why do `antigravity`/`relay-agy` list 18 models while `agy` and the Antigravity UI show
Helion, Neon, Carbon, Hydrogen and orchestrator models? Consumer documents: root-cause analysis
`2026-12-22-22-53-antigravity-account-roster-root-cause.md`, product tree, and the plan's Step 8 acceptance.
Source: local measured commands on 2026-12-22 from 22:27 CST and the Antigravity Cloud Code endpoint
`https://daily-cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels` (HTTP POST). Owner: project maintainer.
Relevant versions: `agy` 1.5.30 (first capture) and `agy` 1.6.3 (UA capture) on macOS; proxy at commit `b770f8e`.
Access method: local CLI, local TLS capture of `agy fetchAvailableModels`, and direct HTTPS with the active proxy
account token. Exclusions: raw upstream response bodies and account emails were not retained; captures are sanitized
measurement records, not full provider responses.

## Captured material and checksum

| Path | Kind | Retrieval status | SHA-256 | Derivative |
|---|---|---|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json` | application/json; sanitized measurement (account roster) | complete for model-id lists and UA probes | `48d951f09674d0b23c454b16a8296689be93a5cddc8143f113858bf968e08e03` | none |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json.sha256` | checksum sidecar | generated with `shasum -a 256` | n/a | n/a |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` | application/json; sanitized measurement (User-Agent gate) | complete for UA probes, counts, target ids and added ids | `fb26243db0beead1a34913c9e3205d40cc77464b559fe7f268a140840fd55989` | none |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json.sha256` | checksum sidecar | generated with `shasum -a 256` | n/a | n/a |

Generation commands: `shasum -a 256 docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json > docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json.sha256` and `shasum -a 256 docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json > docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json.sha256`.
Verification commands: `shasum -a 256 -c` on both sidecars → each exit 0 and `OK`.

## Claim extraction

| Claim used | Exact measurement | Source location | Version/applicability | Consumer section |
|---|---|---|---|---|
| `agy` sees 23 model ids | `model_counts.agy = 23`; ids in `agyModels` | measurement.json `agyModels` | `agy` 1.5.30, epistelabs account, 2026-12-22 | root-cause minimal reproduction; product tree |
| Proxy active account sees 18 model ids | `model_counts.proxy = 18`; ids in `proxyModels` | measurement.json `proxyModels` | proxy account at 2026-12-22 | root-cause; implementation before/after |
| UA variants do not change the proxy count | nine `userAgents` all observed `observedModelCount = 18`, Neon/Helium false | measurement.json `uaProbeOnProxyAccount` | proxy account, direct endpoint | root-cause H1 rejected |
| Proxy and `agy` accounts differ before alignment | `proxyActive` and `agyActive` redacted ids differ | measurement.json `accounts`; `agy` log line 68 | 2026-12-22 | root-cause H3 |
| Exact agy CLI User-Agent returns full roster | `agyCliCaptured.modelCount = 40`; all 23 `agyModelIds` present; `missingAgyModelIds = []`; IDE UA `proxyIde.modelCount = 18` | UA measurement.json `uaGateProbes` | 2026-12-23, epistelabs active account | root-cause minimal reproduction; implementation design; scenarios; operator oracle |
| Minimal CLI UA is insufficient | `minimalCli.modelCount = 37`; missing added ids `gemini-flash-worker-agy`, `gemini-pro-orchestrator`, `gemini-pro-orchestrator-neon` | UA measurement.json `uaGateProbes.minimalCli` | 2026-12-23 | root-cause H1; exact constant selection |
| Body/project/track headers do not change the count | `agyCliLinuxWithTrackHeader.modelCount = 40`; body `{"project":"aicode-consumers"}` + `X-Aicode-Account-Track: consumer` | UA measurement.json `uaGateProbes.agyCliLinuxWithTrackHeader` | 2026-12-23 | implementation design (header-only change) |

## Freshness and replacement

Refresh trigger: any new model id observed in `agy`/Antigravity or any change to the upstream `fetchAvailableModels`
request shape. Expiry condition: account roster changes (new model or account tier change) or a newer sanitized
measurement supersedes this capture; preserve this file and its sidecar as historical evidence rather than editing it.
Affected claims if changed: expected Step 8 model count and root-cause hypothesis H4.

## Required diagrams

**Flowchart: roster measurement capture**

![2026-12-22-22-53-antigravity-account-roster-reference-capture](2026-12-22-22-53-antigravity-account-roster-reference-capture.drawio.svg)

## Integrity gates

- `shasum -a 256 -c docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json.sha256` and `shasum -a 256 -c docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json.sha256` in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` → each exit 0 and `OK`.
- `python3 -m json.tool` on both measurement files → each exit 0.
- Negative control (in scratch): copy the capture and sidecar; verify the unchanged copy passes; alter only the copy and require `shasum -a 256 -c` to fail nonzero. Do not alter the authoritative capture.
- `bun run lint:docs` → exit 0; changed capture links resolve.

## Negative requirements

Reject changed bytes, a truncated capture, a mismatched version, unsupported interpretation, or an inaccessible source
presented as read. Never print account identifiers or tokens; the measurements use redacted account labels. Never
regenerate the expected sidecar after tampering. Retain retrieval evidence, review result, and Diagrams table.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-reference-capture.drawio` | flowchart | Flowchart: roster measurement capture | none | top |
