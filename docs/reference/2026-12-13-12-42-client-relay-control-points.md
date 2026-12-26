# Client relay control points (2026-12-13-12-42)

Targets: `agy` 1.5.29 (Go 1.28, closed binary), Claude Code 2.1.311 (sealed Bun bundle), Codex CLI 0.170.0
(Rust, closed binary). Terms: shape (observed facts with provenance), schema (derived, code-enforced),
control point (one address where a shape value is decided), seam (O outbound / I inbound / S steering),
relay (proxy hands a turn to the real client and takes the answer back).
Status: `agy` seams measured; `claude` blocked on weekly quota (resets 21:00 America/Mexico_City 2026-12-13);
`codex` blocked unsigned (401, needs user login).

## Control-point table

# Control-point table (live teardown; amendment A, 2026-12-13)

One row per measured seam: client, seam code (O = outbound request bytes, I = inbound response bytes,
S = steering envelope), address in the traced build, hits on a completed turn, log evidence.

| client | seam | control point | address | hits | evidence |
|---|---|---|---|---|---|
| agy | O | `v1internal GenerateContentRequest.ProtoReflect` | `0x10099c010` | 8 (tool turn), 4 (minimal) | `probe4.log`, `probe3.log`, `breakpoint list` |
| agy | I | `v1internal GenerateContentResponse.ProtoReflect` | `0x10099c340` | 28 (tool turn), 14 (minimal) | `probe4.log`, `probe3.log`, `breakpoint list` |
| agy | S | `FetchAvailableModelsRequest.ProtoReflect` (model list) | `0x100998b50` | 3 | `obs/hits.log`, `breakpoint list` |
| agy | S | `local Backend.SendUserCascadeMessage` (cascade builder, in-process) | `0x1037f7e50` | 1 | `probe4.log`, `breakpoint list` |
| claude | O | unknown (live precondition refused 403) | — | 0 | `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/preconditions.log` |
| claude | I | unknown (live precondition refused 403) | — | 0 | `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/preconditions.log` |
| claude | S | unknown (live precondition refused 403) | — | 0 | `docs/reference/2026-12-22-13-31-claude-code-rea-teardown/preconditions.log` |

Refuted (0 hits on completed turns, kept as negative evidence): `agy` O/S
`SendUserCascadeMessageRequest.ProtoReflect` `0x100a57150`; `agy` S `protoTrajectory.StepSize` `0x100917380`.

## Rewrite table

# Rewrite table (substitutions the proxy may apply, per control point)

`agy` rows measured 2026-12-13 (amendment A); `claude` rows remain unknown after the 2026-12-22 403 live precondition; `codex` rows pending their seams.

| client | seam | substitution | value source | status |
|---|---|---|---|---|
| agy | O `0x10099c010` | model string → caller's model | shape `envelope` model rows | defined, not applied |
| agy | O `0x10099c010` | `tools.opencode.*` → `tools.agy.*` (and back on answers) | namespace-alias law (AGENTS.md §3) | defined, not applied |
| agy | O `0x10099c010` | thinking budget ← catalog `thinkingBudget`, verbatim | catalog-exact law (AGENTS.md §3) | defined, not applied |
| agy | O `0x10099c010` | system prompt ← caller rules | `AGENTS.md`-as-rules mechanism (`min3.log`, `probe5.log`) | defined, not applied |
| agy | I `0x10099c340` | `functionCall`/`functionResponse` parts → caller tool protocol | `GenerateContent` parts (`agy-turn.md`) | defined, not applied |
| agy | S `0x100998b50` | model list ← proxy catalog (kept, fetched once) | model-list cache law (AGENTS.md §4) | defined, not applied |

## Turns

### agy

# Relay turn — `agy` (step 6, 2026-12-13)

## Caller drive
Local caller: `run-probe4.cmd` under LLDB (harness), prompt injected via `-p` (the client never sees a caller,
executes only its own tools, shows nothing — transport only). Workspace `/tmp/tws` for the system-prompt turn,
`/tmp` otherwise. Client: immutable `obs2/agy-observer` (agy 1.5.29).

## Request bytes (client's own)
- model: default alias `Gemini 3.8 Flash (Medium)` → `Gemini 4 Hydrogen (High)`; `--effort low` →
  `Gemini 4 Hydrogen (Low)` (`model_config_manager.go:379 Propagating…`, `effort.log`, `probe5.log`).
- user text: `Run \`ls /tmp | head -3\` then reply with exactly: relay-tools-1` (`probe4`); `Say hello` (`probe5`,
  with `/tmp/tws/AGENTS.md` = `Reply to every prompt in exactly 3 words.`).
- tools offered: CLI toolset incl. `run_command` (`{"CommandLine","WaitBeforeAsync":5000,"toolSummary"}` schema seen
  in conv `35a5771d…` step-2 payload).
- system prompt: workspace `AGENTS.md` injected as rules (oversize logs `Rule file … truncated by 4153 bytes`,
  `min3.log`); small files load silently and steer behavior (`probe5` vs control).
- wire form: `v1internal GenerateContentRequest` (seam `0x10099c010`, 8 hits on tool turn, 4 on minimal).

## Response bytes (client's own)
- trip 1: `functionCall run_command call_11355422654994005682` (conv step 2); trip 2: final text.
- answers: `relay-tools-1` (tool turn), `Hello to you!` (3-word rule turn), `Hello! How can I help you today?`
  (control, no `AGENTS.md`), `relay-effort-1` (`--effort low`), all exit 0.
- wire form: `v1internal GenerateContentResponse` (seam `0x10099c340`, 28 hits tool turn, 14 minimal, 13 low-effort).

## Substitution list
None applied: this stage proves feed-and-read at the wire. The client's bytes are byte-equal to its own traffic by
construction (the `-p` turn IS the client's own turn); the rewrite table (`rewrite-table.md`) names the future
substitution points (model string, `tools.*` namespace, thinking budget) without applying them.

## Retries
None on success. Under 429 the client retries `machine_generate` with backoff (observed `print.log` retries
4/7.8/13/25 s); the relay inherits the client's retries.

## Queue (one turn at a time)
`relay-call.sh` (atomic `mkdir` lock per client, scratch caller tool). 2026-12-13 `queue-events.log`:
`12:40:20 acquired immediately` (A, sleep-20 tool turn), `12:40:24 queued behind holder` (B),
`12:41:11 turn exit=0` (A), `12:41:11 acquired after queue` + `12:41:22 turn exit=0` (B).
`grep -c 'queued' queue-events.log` → `1`.

## Error slice
Turn window `12:29:33–12:29:37` of `probe4.log`: `grep -c -i 'error'` → `0`. (The 5 `error` lines in the full log
are startup auth-cache warnings, `cache.go`/`rpcs_plugin_auth.go`, before the turn starts.)

## Unknowns with boundaries
- `agy` media in/out: no media prompt run.
- `agy` multi-tool chains: single `run_command` measured.
- `agy` TUI cascade path: TUI under LLDB never reached `machine_generate`.
- `agy` thinkingBudget numeric bytes: label observed, proto bytes not dumped.
- `claude`, `codex`: all seams pending (steps 4-5 blocked, see Status).

## Evidence ledger
- `rea-map/agy-turn.md`, `control-point-table.md`, `rewrite-table.md`, `relay-turns/agy.md`
- `rea-map/obs/agy-turn-slice.log` (39 lines, 0 errors), `rea-map/obs/hits.log`
- `rea-map/probe3.log`, `probe4.log`, `probe5.log`, `effort.log`, `control.log`, `queue-events.log`
- `rea-map/turn4-answer.txt`, `control-answer.txt`, `effort-answer.txt`
- conv `35a5771d-953b-49ed-b6c7-35bcc52a72eb.db` (4 steps, step-2 `run_command` payload)
- shapes: `docs/reference/2026-12-13-12-42-client-relay-shapes/agy.json` (+ schema, `validate-shape.ts` → VALID)
