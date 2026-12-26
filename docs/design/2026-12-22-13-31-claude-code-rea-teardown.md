# Claude Code REA live teardown — non-code design

## Artifact trigger and reader

This deliverable changes no application code. It records measured facts about Claude Code 2.1.352 for the relay planner: the outbound, inbound and steering control points, the observed turn, and the client shape that the future `relay-claude` design consumes. Audience: the maintainer and the relay planner. Output: one evidence record, one shape and schema, and updates to the existing client-relay control-points record. Excluded: proxy implementation, provider registration, credentials, prompt injection, and any change to Claude Code's installation or settings.

## Information architecture

1. Target identity (version, SHA-256, binary format, observer-copy digest).
2. Static REA findings (graph source, evidence IDs, candidate control points, refuted candidates).
3. Live turn record (minimal text, tool call, steering/system-prompt turn; URL, headers in order with secrets redacted, decoded body keys, response type, answers, exit codes).
4. Control-point table rows and rewrite-table rows for `claude`.
5. Shape JSON and derived schema, with each field's provenance.
6. Unknowns and boundaries (quota, TUI vs print, media, raw bytes).
7. Evidence ledger and reproducibility commands.

The canonical control-point document stays `docs/reference/2026-12-13-12-42-client-relay-control-points.md`; the canonical shapes directory stays `docs/reference/2026-12-13-12-42-client-relay-shapes/`. New evidence lives under `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/`. Secrets and personal identifiers are removed before any write; only key names and redacted values appear.

## Completion contract

| Requested item | Deliverable location | Observable acceptance | Source evidence | Verifier |
|---|---|---|---|---|
| Pinned target evidence | `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/target.json` | version `2.1.352`, live SHA-256, observer-copy SHA-256, format `bun-standalone` | `/opt/homebrew/Caskroom/claude-code/2.1.352/claude`, REA inspection | main |
| Static candidates | `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/static-anchors.json` | non-empty candidate list with REA evidence IDs and seed per candidate | REA graph trace | main |
| Live seam rows | `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/runtime-seams.json` | one row per completed turn with seam code, control point, hits, URL and redacted header order | REA Frida/Inspector capture | main |
| Turn record | `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/claude-turn.md` | minimal, tool and steering turns recorded with exact answers and exits | live Claude Code runs | main |
| Control-point record update | existing control-points record | `claude` rows for O/I/S, rewrite rows, status and evidence ledger | above evidence | main |
| Shape and schema | existing shapes directory, `claude.json` and `claude.schema.json` | JSON parses; required keys present; redaction scan clean | above evidence | main |

## Revision and recovery

On a quota refusal, auth failure, or missing REA tool, record the command, exact error, and date; leave the affected `claude` row absent or marked unknown with its boundary rather than inventing a seam. On a changed Claude Code version, restart from target pinning and keep the old evidence file, never overwrite its digest silently. On a failed docs gate, correct the owned file and rerun the same gate. Reversal of publication: edit or remove only the new `claude` entries and the new evidence directory, then rerun the docs lint, diagram gate, and redaction scan; historical evidence files are preserved.

## Required diagrams

![Claude Code REA teardown context](2026-12-22-13-31-claude-code-rea-teardown.drawio.svg)

![Claude Code REA teardown procedure](2026-12-22-13-31-claude-code-rea-teardown-flowchart-procedure.drawio.svg)

## Publication gates

- `bun run lint:docs` in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` → exit 0, PASS.
- Diagram gate in `docs/design/`: each listed source has a fresh `.drawio.svg` with one embedded `content=` and `box_check.py` prints `ok`.
- Redaction scan over the evidence directory and updated reference record → exit 0, matches 0 for secret/token/email patterns.
- `git diff --check` → exit 0; changed paths are only the listed docs deliverables.

Tests, coverage and mutation are exempt because no runtime or application source changes. Executable REA and Claude Code runs are evidence captures, not production code.

## Negative requirements

Do not record credentials, account identifiers, session cookies, emails or full headers. Do not treat a refused turn as a measured seam. Do not equate a missing static hit with absence. Preserve Claude Code's installation, settings and existing sessions; use `--no-session-persistence` and scratch working directories for live turns.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-13-31-claude-code-rea-teardown.drawio` | context | Context: Claude Code REA teardown | none | top |
| `docs/design/2026-12-22-13-31-claude-code-rea-teardown-flowchart-procedure.drawio` | flowchart | Flowchart: Claude Code REA teardown procedure | context | after context |
