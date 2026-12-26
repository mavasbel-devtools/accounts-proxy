![2026-12-23-11-29-antigravity-2-42-recording-mutation-killing-cases](2026-12-23-11-29-antigravity-2-42-recording-mutation-killing-cases.drawio.svg)

# Mutation-killing cases

## Selection trigger and scope
Select when the changed provider/recon source has a unit-plus-component mutation report with survivors or no-coverage mutants. Scope is the changed executable files only, measured in an isolated worktree copy; report in plan scratch.

## Mutation investigation ledger
| Original behavior | Mutated behavior | Minimal discriminating input | Required oracle | Classification |
|---|---|---|---|---|
| macOS profile denies host home | Guard removed or path allowed | Synthetic child reads host sentinel | Denied; sentinel bytes count 0; probe fails | Removed-guard survivor requires test |
| Sandbox adapter rejects unsupported platform | Default to Linux/empty argv | `platform=win32` | Explicit unsupported-platform error; zero child spawns | Default replacement requires test |
| Capture checksum mismatch fails | Return OK unconditionally | Tampered copy with unchanged sidecar | Nonzero exit and no provider handoff | Return-value survivor requires test |
| Measured header value used on model-list request only | Header applied to all requests or omitted | Model-list + turn replay | Exact measured header on model-list; other calls keep pinned `USER_AGENT` | Operator/predicate survivor requires test |
| Redaction hit refuses capture write | Write despite hit | Synthetic secret-shaped token in body | Zero writes; refusal counted | Error-path survivor requires test |

## Equivalence review
A claimed equivalent mutation needs a proof over allowed inputs and the exact inline `# pragma: no mutate` marker beside it; reviewer approval and excluded operator/location are recorded. Difficulty, timing or missing assertion is not equivalence. Unloaded assigned files count as no-coverage.

## Required diagram
![2026-12-23-11-29-antigravity-2-42-recording-mutation-killing-cases](2026-12-23-11-29-antigravity-2-42-recording-mutation-killing-cases.drawio.svg)

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-mutation-killing-cases.drawio | flowchart | Flowchart: mutation adjudication | none | top |
