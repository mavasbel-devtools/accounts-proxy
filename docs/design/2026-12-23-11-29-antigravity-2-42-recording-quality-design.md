![2026-12-23-11-29-antigravity-2-42-recording-quality-design](2026-12-23-11-29-antigravity-2-42-recording-quality-design.drawio.svg)

# Quality design: recording and capture

## Purpose
Make isolation, capture integrity, replay behavior and coverage measurable before provider changes land.

## Quality attribute scenarios
| Attribute | Stimulus | Measurable response | Evidence |
|---|---|---|---|
| Isolation | Sandboxed child tries to read a host home path | Probe reports blocked; no host bytes returned; guard unchanged | `RECORD-1`, `RECORD-N1`, security abuse sequence |
| Capturability | Headless/GUI client runs a model-list and one turn | Request/response flows captured with exact headers, bodies and schema evidence | `RECORD-2`, live capture |
| Integrity | Capture bytes are altered after checksum write | `shasum -a 256 -c` exits nonzero; provider work blocked | `RECORD-3`, `RECORD-N3` |
| Replayability | Provider replay receives measured client request | Exact measured headers/schema accepted; wrong User-Agent or malformed shape rejected | `SYNC-1`, `SYNC-N1`, `SYNC-N2` |
| Gate strength | Changed unit/component code is mutated | Mutation score 100%; surviving count 0; no-coverage count 0 | scoped mutation report |

## Test strategy
![2026-12-23-11-29-antigravity-2-42-recording-quality-design-flowchart-test-order](2026-12-23-11-29-antigravity-2-42-recording-quality-design-flowchart-test-order.drawio.svg)

Unit tests cover pure macOS profile/argv/path rules; component tests use fake process and port boundaries; live tests exercise the real installed app in the isolated profile; e2e tests replay the measured profile through the real composition root. Unit/component/e2e coverage is 100%; e2e has no mutation gate.

## Traceability and mutation
![2026-12-23-11-29-antigravity-2-42-recording-quality-design-flowchart-mutation](2026-12-23-11-29-antigravity-2-42-recording-quality-design-flowchart-mutation.drawio.svg)

Each scenario in `2026-12-23-11-29-antigravity-2-42-recording-scenarios.md` maps to at least one tier and a negative companion. The granularity report must show zero missing mappings. Mutation focuses on changed executable files and is killed by unit+component suites together.

## Required diagrams
![2026-12-23-11-29-antigravity-2-42-recording-quality-design](2026-12-23-11-29-antigravity-2-42-recording-quality-design.drawio.svg)

![2026-12-23-11-29-antigravity-2-42-recording-quality-design-flowchart-test-order](2026-12-23-11-29-antigravity-2-42-recording-quality-design-flowchart-test-order.drawio.svg)

![2026-12-23-11-29-antigravity-2-42-recording-quality-design-flowchart-mutation](2026-12-23-11-29-antigravity-2-42-recording-quality-design-flowchart-mutation.drawio.svg)

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-quality-design.drawio | context | Context: recording quality boundary | none | top |
| 2026-12-23-11-29-antigravity-2-42-recording-quality-design-flowchart-test-order.drawio | flowchart | Flowchart: test and gate order | quality design | section Test strategy |
| 2026-12-23-11-29-antigravity-2-42-recording-quality-design-flowchart-mutation.drawio | flowchart | Flowchart: mutation adjudication | quality design | section Traceability and mutation |
