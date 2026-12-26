# Delivery plan — Claude Code REA live teardown

![Claude Code REA plan](../design/2026-12-22-13-31-claude-code-rea-teardown-plan.drawio.svg)

## Header
| Field | Value |
|---|---|
| Objective | Measure Claude Code 2.1.352 control points with REA and publish the `claude` client shape and evidence |
| Repository | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` |
| Session record | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/sessions/ses_d9a4a978bffePcXS1fkzerdvlo.md` |
| Worktree | none — documentation-only scope stays in `docs/` (`AGENTS.md` §7.1) |
| Base commit | `b770f8ea1bec18f351172471c243b3042c84ca4a` |
| Plan file | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-13-31-claude-code-rea-teardown-plan.md` |
| Approval sidecar path | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-13-31-claude-code-rea-teardown-plan.md.sha256` |
| Authorization source | approved plan digest + Plannotator decision recorded in session record |
| Scratch | `/private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-22-13-31-claude-code-rea-teardown-plan` |

## Scope and exclusions

Deliver: pinned target evidence, static REA candidate record, live turn records and seam rows, `claude` control-point and rewrite rows in the existing client-relay record, and `claude.json`/`claude.schema.json` in the existing shapes directory. Preserve: Claude Code installation, settings, plugins, existing sessions, the proxy code, and the measured `agy` rows. No credential is read into output; no token, account id, email or full auth header is written. No network request is made to any host other than Claude Code's normal turn endpoint. No application code, provider, or config changes.

## Architecture and scenarios

Design: [2026-12-22-13-31-claude-code-rea-teardown.md](../design/2026-12-22-13-31-claude-code-rea-teardown.md). Positive scenarios: minimal print turn completes; tool turn reaches a tool call and final answer; steering turn proves `--append-system-prompt` or `--model`/`--effort` changes the outbound envelope. Negative scenarios: quota/auth refusal leaves the seam row unknown with exact evidence; a missing static seed is recorded as no-match, not absence; a redaction hit blocks publication.

Selected rows of the selection matrix:

| Trigger evidence | Template source | Completed artifact | Requirement authority |
|---|---|---|---|
| Documentation-only change | `coding-knowledge/assets/templates/designs/documents/foundation/non-code-design.md` | `docs/design/2026-12-22-13-31-claude-code-rea-teardown.md` | design document |
| Documentation-only change | `coding-knowledge/assets/templates/plans/extensions/documentation-only.md` | this plan, Whole gate | documentation gates |
| Measured facts for a project decision | `coding-knowledge/assets/templates/designs/documents/knowledge/reference-capture.md` | `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/` and updated existing reference record | evidence ledger |
| Session record update | `coding-knowledge/assets/templates/designs/documents/knowledge/session-record.md` | existing session record | final status |

## Stages and step contracts

| Stage | Step | Outcome | Dependencies | Executor | Progress number |
|---|---|---|---|---|---|
| 1 | Pin target and baseline | target SHA, observer copy and untouched-tree ledger | none | main | steps 1/6 |
| 1 | Check live preconditions | one minimal `claude -p` result or exact refusal | step 1 | main | steps 2/6 |
| 2 | Static REA graph candidates | static-anchors.json with evidence IDs | step 2 | subagent | steps 3/6 |
| 3 | Live REA seam capture | runtime-seams.json and claude-turn.md | step 3 | main | steps 4/6 |
| 4 | Shape and record assembly | updated record, claude.json and schema | step 4 | main | steps 5/6 |
| 5 | Final docs gates and close | green docs/diagram/redaction gates and closed record | step 5 | main | steps 6/6 |

### Stage 1 — Pin target and baseline

| Contract field | Completed value |
|---|---|
| Outcome | Target identity, immutable observer copy, and recorded starting tree and config state |
| Inputs | `/opt/homebrew/Caskroom/claude-code/2.1.352/claude`; `/opt/homebrew/bin/claude`; scratch directory |
| Writable scope | scratch only; `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/target.json` |
| Untouched scope | Claude Code install, `~/.claude`, repository source, existing docs |
| Commands | `mkdir -p {scratch}`; `cp /opt/homebrew/Caskroom/claude-code/2.1.352/claude {scratch}/claude-observer`; `shasum -a 256 /opt/homebrew/Caskroom/claude-code/2.1.352/claude {scratch}/claude-observer`; record `claude --version`, `git status --short`, and `stat -f '%SB %Sm'` of `~/.claude` |
| Expected binary gates | `test -x {scratch}/claude-observer && test -f docs/reference/2026-12-22-13-31-claude-code-rea-teardown/target.json` → exit 0; `shasum -a 256 -c` on target sidecar → `OK` |
| Recovery | If copy or hash fails, stop before any live turn; delete only the owned observer copy and rerun the pin step |
| Retained items | `target.json`; observer copy under scratch for the run |
| Progress number | steps 1/6 |

### Stage 1 — Check live preconditions

| Contract field | Completed value |
|---|---|
| Outcome | One minimal turn result or an exact refusal that blocks seam measurement |
| Inputs | step 1 observer copy; existing Claude account state; scratch workspace |
| Writable scope | scratch run directory; no repository files |
| Untouched scope | `~/.claude` sessions (use `--no-session-persistence`); settings; credentials |
| Commands | `cd {scratch}/turn-min && {scratch}/claude-observer -p --no-session-persistence --strict-mcp-config --output-format json "Reply with exactly: claude-rea-min"` |
| Expected binary gates | exit 0 with exactly one JSON result containing `claude-rea-min`; if refused, record exit code and exact refusal in `preconditions.log` and stop stage 3 |
| Recovery | Quota/auth refusal marks live seam rows unknown with the exact error and boundary; do not loop retries; report owner as the user |
| Retained items | `preconditions.log` under scratch or evidence directory if redacted |
| Progress number | steps 2/6 |

### Stage 2 — Static REA graph candidates

| Contract field | Completed value |
|---|---|
| Outcome | `static-anchors.json` with seed, REA evidence ID, candidate control point, source location and no-match flags |
| Inputs | observer copy; REA MCP server; seeds `/v1/messages`, `anthropic-beta`, `metadata.user_id`, `thinking`, `tool_use`, `system`, `model` |
| Writable scope | `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/static-anchors.json`, `static-evidence.md` |
| Untouched scope | binary, settings, source tree |
| Commands | REA `analyze_javascript_application` or `inspect_artifact` on `{scratch}/claude-observer`; `trace_application_feature` for each seed; record evidence IDs and coverage |
| Expected binary gates | `python3 -c 'import json;d=json.load(open("docs/reference/2026-12-22-13-31-claude-code-rea-teardown/static-anchors.json"));assert d["clientVersion"]=="2.1.352" and len(d["seeds"])>=4 and all("evidence_id" in s for s in d["seeds"])'` → exit 0 |
| Recovery | On REA timeout or partial coverage, retain partial evidence, record the exact limitation, and stop before claiming a missing seam is absent |
| Retained items | `static-anchors.json`, `static-evidence.md` |
| Progress number | steps 3/6 |

### Stage 3 — Live REA seam capture

| Contract field | Completed value |
|---|---|
| Outcome | Runtime seam rows for O/I/S from completed minimal, tool and steering turns, with redacted header order and decoded body keys |
| Inputs | steps 2–3; REA `instrument_with_frida` or `observe_javascript_runtime`; scratch workspaces |
| Writable scope | `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/runtime-seams.json`, `claude-turn.md`, `claude-shape.schema.json` candidate |
| Untouched scope | proxy source, existing `agy` evidence, Claude installation/settings/sessions |
| Commands | spawn `{scratch}/claude-observer -p --no-session-persistence --strict-mcp-config` with REA Frida hook on `globalThis.fetch` (or Inspector target if available); run minimal, one-tool (`--tools Bash`) and steering (`--append-system-prompt`, `--model`, `--effort`) turns in separate scratch dirs; write redacted captures |
| Expected binary gates | at least one completed turn with non-empty O and I rows; tool turn shows a tool_use/tool_result round; steering turn shows a changed outbound envelope; `grep -RInE 'sk-ant-[A-Za-z0-9_-]{8,}|Bearer [A-Za-z0-9._-]{12,}|"refresh_token"|"access_token"|"id_token"' docs/reference/2026-12-22-13-31-claude-code-rea-teardown` → exit 1 with 0 matches (or exit 0 with zero output under `grep -c` = 0) |
| Recovery | A refused or crashed turn records its exact error and leaves that row unknown; preserve prior evidence; rerun only after a corrective change within scope |
| Retained items | redacted `runtime-seams.json`, `claude-turn.md` |
| Progress number | steps 4/6 |

### Stage 4 — Shape and record assembly

| Contract field | Completed value |
|---|---|
| Outcome | `claude` rows added to the canonical control-point and rewrite tables; `claude.json` and `claude.schema.json` written with provenance |
| Inputs | step 4 evidence; existing `docs/reference/2026-12-13-12-42-client-relay-control-points.md`; existing shapes directory |
| Writable scope | existing control-points record; `docs/reference/2026-12-13-12-42-client-relay-shapes/claude.json` and `claude.schema.json`; evidence directory |
| Untouched scope | `agy` rows and evidence; source; configuration |
| Commands | assemble shape JSON from measured rows; run `python3 -c` required-key check; run `bun run lint:docs`; run diagram gate commands for the three diagrams |
| Expected binary gates | shape JSON parses with required top-level keys `client`, `clientVersion`, `transport`, `seams`, `envelope`, `unknowns`; `bun run lint:docs` → exit 0, PASS; each diagram gate `test file.drawio.svg -nt file.drawio && grep -c '<svg[^<>]*content=' file.drawio.svg` → 1 and `box_check.py` → `ok` |
| Recovery | Failed JSON/redaction/lint gate corrects only owned files and reruns; a contradiction between static and live evidence is recorded as an explicit unknown, not reconciled by guess |
| Retained items | updated record, shape/schema, evidence directory |
| Progress number | steps 5/6 |

### Stage 5 — Final docs gates and close

| Contract field | Completed value |
|---|---|
| Outcome | Final gate evidence, classified paths, updated session record and handoff to relay-claude planning |
| Inputs | steps 1–5 |
| Writable scope | existing session record; this plan's completion section; scratch cleanup |
| Untouched scope | all pre-existing files and unrelated docs |
| Commands | `git status --short`; `git diff --check`; `git diff --stat`; `bun run lint:docs`; `test ! -e {scratch}/owned-temp` proof for deleted scratch items; record all changed paths |
| Expected binary gates | `git diff --check` → exit 0; `bun run lint:docs` → exit 0, PASS; changed paths match the inventory exactly; no scratch deletion path remains (`test ! -e {path}` → exit 0) |
| Recovery | Leave unclassified paths untouched and report them; restore only session-owned scratch/config effects; stop short of commit until user integration choice |
| Retained items | final evidence files under `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/`; existing record updates; session record |
| Progress number | steps 6/6 |

## Execution and cache isolation

1. No worktree is created: this is documentation-only; code in `packages/` and `apps/` is untouched.
2. `TMPDIR`, REA session caches and live-turn scratch workspaces stay under `{scratch}`; `HOME` and Claude settings are not rewritten.
3. Live turns use `--no-session-persistence`; any file created in `~/.claude` during a run is inventoried before/after and reported, not silently deleted.
4. Each step has one attempt per documented approach; a failed approach is reported with its exact output and no unbounded retry loop.

## Whole gate

| Check | Command and working directory | Expected binary result | Evidence path | Applicability reason |
|---|---|---|---|---|
| Docs lint | `bun run lint:docs` in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` | exit 0, PASS | `/tmp/claude-rea-lint.log` | changed docs |
| Diagram export/box gate | per Diagram row, `test file.drawio.svg -nt file.drawio && grep -c '<svg[^<>]*content=' file.drawio.svg` and `python3 .../box_check.py file.drawio` in `docs/design` | exit 0, count 1, `ok` | scratch diagram log | every diagram |
| Redaction scan | `grep -RInE 'sk-ant-[A-Za-z0-9_-]{8,}|Bearer [A-Za-z0-9._-]{12,}|"refresh_token"|"access_token"|"id_token"|@' docs/reference/2026-12-22-13-31-claude-code-rea-teardown docs/reference/2026-12-13-12-42-client-relay-control-points.md docs/reference/2026-12-13-12-42-client-relay-shapes/claude.json` | exit 1 with zero matches (or `grep -c` = 0) | scratch scan log | live evidence may contain personal data |
| Shape structure | `python3 -c 'import json; d=json.load(open("docs/reference/2026-12-13-12-42-client-relay-shapes/claude.json")); assert all(k in d for k in ("client","clientVersion","transport","seams","envelope","unknowns"))'` | exit 0 | scratch shape log | JSON deliverable |
| Patch hygiene | `git diff --check` | exit 0 | scratch diff log | changed docs |
| Tests/coverage/mutation | none | exempt | — | no code changed |

## Required diagrams

Main plan diagram: `Plan: Claude Code REA live teardown` in `docs/design/2026-12-22-13-31-claude-code-rea-teardown-plan.drawio`. Design context and procedure diagrams are embedded in the design document. The plan diagram lists each stage box with its steps and runner; no diagram is split or zoomed.

## Failure and rollback

Last reversible point is before the first live turn: only the observer copy and evidence directory have changed. A live refusal is evidence, not a passing seam; stop the affected capture and record the error. No irreversible action is authorized. Any publication change is reverted by editing only the new `claude` rows/files and rerunning docs lint, diagram gate and redaction scan. Plan changes follow `AGENTS.md` §3.2 and the plan-change control.

## Retained

| Absolute path | Reason |
|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-22-13-31-claude-code-rea-teardown/` | owned evidence record and redacted captures |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-13-12-42-client-relay-shapes/claude.json` | client shape |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-13-12-42-client-relay-shapes/claude.schema.json` | derived shape schema |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-13-12-42-client-relay-control-points.md` | updated canonical record |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-13-31-claude-code-rea-teardown.md` and its two diagram pairs | design and diagram deliverables |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-13-31-claude-code-rea-teardown-plan.md` and sidecar | approved plan |
| `/private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-22-13-31-claude-code-rea-teardown-plan/` | scratch evidence until closure |
| `/Users/mavasbel/.opencode/plan/reviews/claude-code-rea-01.json` | Plannotator review result for this plan version |

## Completion

1. Run review rounds until a clean pass or the stop rule.
2. Bind this plan with `shasum -a 256 <absolute plan> > <absolute plan>.sha256`; verify `shasum -a 256 -c` prints `OK`.
3. Record final gate evidence, user integration choice, residue closure and final session status.
4. Next action after closure: hand the measured `claude` shape/control points to the relay-claude provider planner; no provider code is in this scope.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-13-31-claude-code-rea-teardown-plan.drawio` | plan | Plan: Claude Code REA live teardown | none | top |
| `docs/design/2026-12-22-13-31-claude-code-rea-teardown.drawio` | context | Context: Claude Code REA teardown | none | top of design |
| `docs/design/2026-12-22-13-31-claude-code-rea-teardown-flowchart-procedure.drawio` | flowchart | Flowchart: Claude Code REA teardown procedure | context | host: `docs/design/2026-12-22-13-31-claude-code-rea-teardown.md` |
