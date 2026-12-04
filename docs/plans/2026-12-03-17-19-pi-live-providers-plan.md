# Plan — pi live tier closed for all seven accounts-proxy providers

- Plan file: `/Users/mavasbel/.opencode/plan/2026-12-03-17-19-pi-live-providers-plan.md` (copied by step 0.3 to
  `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-pi-live-providers/docs/plans/2026-12-03-17-19-pi-live-providers-plan.md`)
- Created: `2026-12-03-17-19` (`date +%Y-%m-%d-%H-%M`)
- Repository: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` (`{R}` below)
- Worktree and branch: `{R}/worktrees/feat-pi-live-providers` (`feat-pi-live-providers`, `{W}` below)
- Session record: `{W}/docs/sessions/ses_e1d2bb206ffeA1ncekZZy0G4WO.md` (existing record, appended)
- Executed against: `origin/main` at `704a7a2` (`git -C {R} log -1 --format=%h origin/main` → `704a7a2`, 2026-12-03),
  recorded as `{base}`
- Plan SHA-256 at approval: `/Users/mavasbel/.opencode/plan/2026-12-03-17-19-pi-live-providers-plan.md.sha256`;
  `shasum -a 256 -c` prints `OK` before step 0.1 or nothing runs
- Baseline gate: `{baseline}` = output of step 0.4 (`bun run verify` on the unchanged worktree)
- Scratch root: `/private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_e1d2bb206ffeA1ncekZZy0G4WO/pi-live-providers` (`{S}` below)

## Objective

**Why.** pi support (plan 2026-11-15-23-52, merged `c9dfd61`) is wired for all seven providers — `pi --list-models`
on 2026-12-03 lists `ap-antigravity` 17, `ap-claude` 13, `ap-openai` 8, `ap-opencode` 146, `ap-opencode-go` 47,
`ap-openrouter` 468, `ap-cheaper-inference` 339 — but its live tier closed red on account state
(`docs/sessions/ses_e1d2bb206ffeA1ncekZZy0G4WO.md:422-425`): claude 429 ×10, openai 401 `invalid_grant`,
opencode 400/410/429 on its free cells, opencode-go 403/410. Since then: openai was re-logged in on 2026-12-03T23:14Z
(`login-callback` in `{R}/.cache/logs/2026-12-03-87415-usage*.jsonl`); claude answered 360/360 upstream calls `200` on
2026-12-03; antigravity quota reads weekly 99 % / 5-hour 100 %; openrouter key `limit: null`; cheaper-inference wallet
$13.73. The opencode free cells are dead three ways (`minimax-m2.1-free` 400 unavailable, `crouton-alpha-free` 410
deprecated, `beam-free` 429 exhausted) although the reference catalog still lists all three, so the catalog cannot pick
replacements; only a probe can.

**What.**
1. `{W}/apps/pi-extension/tests/live/pi-opencode.test.ts` names, per pi api, an opencode model proven to answer today
   (step 1.2 table), and its header comment states the probe evidence.
2. The pi live suites (`apps/pi-extension/tests/live`, step 2.1) against a disposable daemon: every live test passes except the opencode-go cells answering 403
   (subscription required), which are recorded **blocked** with evidence (user decision 2026-12-03).
3. `{W}/docs/issues/{ts}-opencode-go-subscription-blocked.md` (`{ts}` = `date +%Y-%m-%d-%H-%M` at step 3.1) records the
   blocked opencode-go cells.
4. The user's own pi (installed extension, daemon `:4141`) answers `OK` once per provider, opencode-go excepted.
5. Merged into `main` and pushed after the user chooses how (AGENTS.md 7.5); worktree, branch, disposable daemon and
   scratch removed with proof.

**Out of scope.** Wiring Claude Code, Codex or the agy CLI to the proxy; the `fix-antigravity-cli-wire` worktree;
buying OpenCode Go; any product (`src/`) change; editing `pi-opencode-go.test.ts` (kept as is, user decision).

**Requirements checked before starting** (2026-12-03, read-only): daemon pid 87415 listens on `127.0.0.1:4141`
(`lsof`); `/.well-known/pi` → 200; pi 1.5.2 (`pi --version`); `{R}` clean, local `main` 1 behind `origin/main`
(`rev-list --left-right --count` → `1 0`), fast-forwardable (`merge-base --is-ancestor main origin/main` → yes);
accounts present for claude, openai, antigravity, opencode, openrouter ×2, cheaper-inference, none `needsLogin`.

**Spend rule** (user decision 2026-12-03, "Minimal, cheapest", as amendment 1): one turn per cell, cheapest working
model, existing caps (plain 32, tool 64/128 as committed, anthropic budget-thinking 2048). Probes in step 1.2 are
capped at 6 per api (24 total, each `maxTokens` 32). Free models first; a paid model only when every free candidate
of that api fails.

**Use cases in scope** (feature `pi-inference`, design `docs/design/2026-11-15-23-52-pi-compatibility-product.md`):

| Feature | Use case id | Component scenario | Live suites (dependency → use case) |
|---|---|---|---|
| pi-inference | uc-pi-4 (tool turn), uc-pi-5 (thinking / negatives), uc-pi-7 (antigravity tool id) | unchanged, `packages/dialect-pi/tests/component/*`, `apps/pi-extension/tests/component/*` | claude, antigravity, openai, openrouter, opencode, opencode-go, cheaper-inference → as tagged in `apps/pi-extension/tests/live/pi-*.test.ts` |

No use case is added or removed; the granularity report must stay `PASS`.

**Retained after the plan.**

| Path | Reason |
|---|---|
| none | — |

## Stage 0 — Worktree, snapshot, baseline

**Why.** AGENTS.md 7.1–7.7, 3.8, 3.10. **What.** `{W}` on `feat-pi-live-providers` at `{base}`, its environment,
marker plus before-listing in `{S}`, the plan copy in `{W}/docs/plans/`, `{baseline}`.
**Stage gate.** `git -C {W} rev-parse --short HEAD` → `704a7a2` before the plan commit; `test -f {S}/marker` → 0;
`{S}/baseline-verify.txt` exists with an exit line.

### Step 0.1 — Fast-forward local main
- runs in: main session (touches the main checkout's default branch; AGENTS.md 4.7 keeps branch moves on `main` here)
- action: run
- target: `git -C {R} merge --ff-only origin/main`
- content: the command above, after `git -C {R} fetch`
- depends on: none
- gates: 1. `git -C {R} rev-parse --short main` → `704a7a2`. 2. `git -C {R} status --porcelain` → empty.
- problems: `Not possible to fast-forward` (someone committed on local `main`) → stop, escalate; dirty tree → stop.
- escalation: user — "local main diverged from origin/main: <log both sides>; merge, rebase or stop?"
- failure: nothing changes (ff-only is atomic); undo = `git -C {R} reset --keep a1cf9cb` only on user request.
- returns: n/a

### Step 0.2 — Worktree, marker, before-listing
- runs in: subagent general
- action: create
- target: `{W}`
- content: `git -C {R} worktree add --no-track -b feat-pi-live-providers {W} origin/main`; `mkdir -p {S}`;
  `touch {S}/marker`; write `{S}/before.txt` = `ls -la $TMPDIR /tmp ~/.opencode/plan {R}/.cache {R}/.cache/logs`,
  `git -C {R} status --porcelain --ignored`, `git -C {R} worktree list`, `git -C {R} branch --all`,
  `git -C {R} stash list`, `lsof -nP -iTCP:4142-4149 -sTCP:LISTEN`.
- depends on: 0.1
- gates: 1. `git -C {R} worktree list` shows `{W}` `[feat-pi-live-providers]`. 2. `git -C {W} rev-parse --short HEAD`
  → `704a7a2`. 3. `test -f {S}/marker && test -s {S}/before.txt` → 0.
- problems: branch exists → stop (never reuse); `/worktrees/` not excluded → it is (`git check-ignore` on the
  existing `worktrees/fix-antigravity-cli-wire` path proves it).
- escalation: user — "branch feat-pi-live-providers already exists at <sha>; reuse or rename?"
- failure: none downstream starts; undo = `git -C {R} worktree remove {W}` + `git -C {R} branch -D feat-pi-live-providers`.
- returns: the three gate outputs and the absolute paths created.

### Step 0.3 — Environment and plan copy
- runs in: subagent general
- action: run
- target: `{W}`
- content: `cd {W} && bun install --frozen-lockfile` (no project setup command exists: `package.json` scripts carry
  none); copy this plan and its `.sha256` to `{W}/docs/plans/`; `cd {W}/docs/plans && shasum -a 256 -c
  2026-12-03-17-19-pi-live-providers-plan.md.sha256` after rewriting the path inside the copy's `.sha256` to the file name.
- depends on: 0.2
- gates: 1. install exit 0. 2. `git -C {W} status --porcelain` lists only the two plan files. 3. shasum → `OK`.
  4. `bun --version` and `pi --version` recorded (expected `1.4.4` with the known 1.4.2 pin drift, `1.5.2`).
- problems: lockfile drift → stop, report (never rewrite the lock).
- escalation: user — "frozen install fails: <stderr>".
- failure: no test can run; undo = delete `{W}/node_modules`.
- returns: gate outputs; created paths.

### Step 0.4 — Baseline gate
- runs in: main session (AGENTS.md 4.7: baseline gates are never delegated)
- action: run
- target: `cd {W} && PATH={S}/no-browser-bin:$PATH bun run verify > {S}/baseline-verify.txt 2>&1; echo exit=$?`
  (`{S}/no-browser-bin/open` and `xdg-open` = `#!/bin/sh\nexit 0`, mode 755, the browser guard of the previous plan)
- content: as target
- depends on: 0.3
- gates: 1. `{S}/baseline-verify.txt` ends with a `GATE:` line and `exit=`. 2. the failing test names are extracted to
  `{S}/baseline-fails.txt` (`grep '(fail)' | sort -u`).
- problems: red baseline is expected (pre-existing host failures, memory #9439) → recorded, never repaired; runaway
  browser tabs → impossible behind the guard; adjacent `bun run verify` of another worktree running → wait for it.
- escalation: user — only if `verify` cannot start (stderr attached).
- failure: no comparison base; the final gate cannot be judged.
- returns: n/a

## Stage 1 — Disposable daemon and the opencode cells

**Why.** Live runs must never stop the user's daemon (memory #8070, #8128). **What.** A daemon on the first free port
in 4142–4149 with home `{S}/daemon-home`; the probe table `{S}/probe.tsv`; the edited `pi-opencode.test.ts`.
**Stage gate.** `curl -s 127.0.0.1:{port}/health` → `"status":"ok"`; every api of `pi-opencode.test.ts` names a
model whose probe row reads `OK`; `bun run typecheck` → exit 0.

### Step 1.1 — Start the disposable daemon
- runs in: subagent general
- action: run
- target: daemon process on `{port}` (first free in 4142–4149, `lsof` proves free)
- content: `mkdir -m 700 {S}/daemon-home`; copy `{R}/.cache/proxy.yaml` with `port: {port}`, copy `{R}/.cache/state/`
  (never `accounts.json`, memory #8070); `ACCOUNTS_PROXY_HOME={S}/daemon-home
  ACCOUNTS_PROXY_ACCOUNTS_FILE={R}/.cache/accounts.json bun {W}/apps/proxy/src/main/cli.ts serve` in the background,
  stdout to `{S}/daemon.out`; record its pid in `{S}/daemon.pid`.
- depends on: 0.4
- gates: 1. `/health` on `{port}` → ok with 7 providers. 2. `/.well-known/pi` on `{port}` → 200. 3. `:4141` still
  served by pid 87415 (or the user's current pid recorded in `{S}/before.txt`).
- problems: port busy → next port; `EADDRINUSE` fatal → next port; daemon exits → read `{S}/daemon.out`.
- escalation: user — "disposable daemon cannot start: <daemon.out tail>".
- failure: no live run; undo = SIGTERM the pid.
- returns: `{port}`, pid, gate outputs.

### Step 1.2 — Probe the opencode candidates
- runs in: subagent general
- action: run
- target: `pi` against `{port}`
- content: for each api, in this order, stop at the first candidate that prints `OK` and exits 0
  (`pi -e {W}/apps/pi-extension/src/main/extension.ts` plus the test's `MINIMAL_FLAGS`
  (`pi-opencode.test.ts:41-50`) with `--tools read` replaced by `--no-tools`, `-p --model ap-opencode/<id> "Reply with exactly: OK"`,
  with a `modelOverrides` `maxTokens: 32` in an isolated `PI_CODING_AGENT_DIR` under `{S}/pi-probe`, env
  `ACCOUNTS_PROXY_URL=http://127.0.0.1:{port}`), then run one tool turn on the winner (the test's own read-tool prompt,
  cap 64); a winner whose tool turn fails is discarded and the next candidate tried. Candidates are restricted to
  `toolCall: true` in `bun run proxy models opencode --json`:
  - anthropic-messages: `opencode/minimax-m2.5-free`, `opencode/minimax-m3-free`, `opencode/qwen3.6-plus-free`,
    `opencode/qwen4-max-free`, then paid `opencode/claude-haiku-5-5` (0.1/0.5)
  - openai-responses: `opencode/muse-spark-1.3-contributor-free`, `opencode/muse-spark-1.2-contributor-free`, then
    paid `opencode/gpt-5-nano` (0.05/0.4)
  - openai-completions: `opencode/big-pickle`, `opencode/deepseek-v4.1-flash-free`, `opencode/glm-5-free`,
    `opencode/kimi-k2.5-free`, then paid `opencode/deepseek-v4-flash` (0.14/0.28)
  - google-generative-ai: `opencode/gemini-3.5-flash-lite` (current cell, paid 0.3/2.5), then `opencode/gemini-3-flash`
  Each row → `{S}/probe.tsv`: api, id, plain status + first 80 chars, tool status. At most 6 probes per api.
- depends on: 1.1
- gates: 1. `{S}/probe.tsv` has one winner per api, or the api row says `none` with every candidate's status.
  2. probe count ≤ 24 (`wc -l`).
- problems: every candidate of an api fails → that api is blocked (no further spend), escalate; 429 with
  `retry-after` ≤ 120 s → one retry after it, counted.
- escalation: user — "no working opencode model for <api>: <rows>; record blocked, or approve a costlier candidate?"
- failure: step 1.3 cannot edit that api; nothing else breaks.
- returns: `probe.tsv` content.

### Step 1.3 — Edit the opencode cells
- runs in: subagent general
- action: edit
- target: `{W}/apps/pi-extension/tests/live/pi-opencode.test.ts`
- content: in `CELLS` (lines 56–59) and `THINKING_TURNS` (lines 64–65) replace each dead id with its step 1.2 winner
  (both `model: "ap-opencode/<id>"` and `id: "<id>"`); keep caps; update the header comment (lines 6–20) with
  "re-derived 2026-12-03 by probe (plan 2026-12-03-17-19 step 1.2)" and the dead ids with their statuses. No other line.
- depends on: 1.2
- gates: 1. `git -C {W} diff --stat` → this file only. 2. `cd {W} && bun run typecheck` → exit 0. 3. `bun test
  {W}/apps/pi-extension/tests/live/pi-opencode.test.ts` without `ACCOUNTS_PROXY_LIVE` → all skip, 0 fail.
  4. `cd {W} && bun scripts/gate/granularity-report.ts` (step of `scripts/gate/verify.ts:50`) → `GRANULARITY: PASS`.
- problems: the anthropic thinking winner is not budget-thinking → keep cap 2048 anyway (2048 ≥ any floor).
- escalation: user — only if typecheck fails for a reason outside this file.
- failure: live run uses dead ids; undo = `git -C {W} checkout -- <file>`.
- returns: the diff.

## Stage 2 — Live proof

**Why.** The open gate of plan 2026-11-15-23-52. **What.** `{S}/live.txt` with every live test result; the user's pi
smoke results in `{S}/smoke.tsv`. **Stage gate.** `comm -23 <(failing names) <(opencode-go cell names)` → empty.

### Step 2.1 — Live tier
- runs in: main session (the tier spends the user's quota; gate judged firsthand, AGENTS.md 4.7)
- action: run
- target: `cd {W} && ACCOUNTS_PROXY_LIVE=1 ACCOUNTS_PROXY_URL=http://127.0.0.1:{port} PATH={S}/no-browser-bin:$PATH bun test --timeout 300000 apps/pi-extension/tests/live > {S}/live.txt 2>&1`
- content: as target. Deliberately not `bun run test:live`: `scripts/gate/run-tests.ts:106-112` runs every workspace's
  `tests/live` (all provider suites), which exceeds the Minimal spend rule; the pi live suites are the open gate.
- depends on: 1.3
- gates: 1. every `(fail)` line is an `opencode-go` cell whose output shows 403 / 410. 2. `antigravity`, `claude`,
  `openai`, `openrouter`, `opencode`, `cheaper-inference`, `pi-binary` → 0 fail.
- problems: 429 / RESOURCE_EXHAUSTED (account windows, memory #9223) → re-run only the failing file once after the
  `retry-after`; still red → recorded blocked with the upstream body, never a code change (memory #9696); empty answer
  on a paid cell → one re-run, then escalate; anything that is not an upstream status → regression, stop.
- escalation: user — "live cell <name> red: <status/body>; record blocked or investigate?"
- failure: stage 2 gate red; nothing merges.
- returns: n/a

### Step 2.2 — The user's own pi, one turn per provider
- runs in: main session (runs against the user's live daemon `:4141` and installed extension)
- action: run
- target: `pi -p --no-tools --no-context-files --no-skills --system-prompt "Answer in one word." --model <model> "Reply with exactly: OK"`
  (flags from `pi --help` lines 21, 35, 53; no `--no-extensions`, which would disable the installed extension under test)
  for one model per provider: the cell model of
  each `pi-<provider>.test.ts` (claude, antigravity, openai, openrouter, opencode, cheaper-inference)
- content: as target, no `-e` and no env (memory #9857); results to `{S}/smoke.tsv`
- depends on: 2.1
- gates: 1. six rows print `OK` with exit 0.
- problems: as 2.1.
- escalation: as 2.1.
- failure: user-facing proof missing; recorded.
- returns: n/a

## Stage 3 — Record, gate, integrate, clean

**Why.** AGENTS.md 2.11–2.14. **What.** Issue doc, session record, design live-matrix note, final gate, merge, push,
no residue. **Stage gate.** final failing set ⊆ baseline failing set; `git -C {R} rev-list --left-right --count
origin/main...main` → `0 0`; every residue path `test ! -e` → 0.

### Step 3.1 — Documents
- runs in: subagent general
- action: create
- target: `{W}/docs/issues/{ts}-opencode-go-subscription-blocked.md`; edits to the session record (new section
  "2026-12-03 live tier, plan 2026-12-03-17-19") and to the live-matrix paragraph of
  `{W}/docs/design/2026-11-15-23-52-pi-compatibility-product.md` (one sentence: opencode-go cells blocked on
  subscription, link to the issue)
- content: probe table, live results per provider, smoke table, blocked cells with their upstream bodies (secrets
  redacted, AGENTS.md 5.3).
- depends on: 2.2
- gates: 1. `cd {W} && bun scripts/gate/lint-docs.ts` → pass. 2. `bun test apps/proxy/tests/unit/docs-in-step.test.ts` → 0 fail.
- problems: lint link error → fix the link.
- escalation: none expected.
- failure: undocumented result; undo = `git checkout` the files.
- returns: created/changed paths.

### Step 3.2 — Final gate and commit
- runs in: main session (AGENTS.md 4.7)
- action: run
- target: `cd {W} && PATH={S}/no-browser-bin:$PATH bun run verify > {S}/final-verify.txt 2>&1`, then
  `git -C {W} add -A && git -C {W} commit -m "test(pi): live cells re-derived for opencode, all providers proven (plan 2026-12-03-17-19)"`
- content: as target
- depends on: 3.1
- gates: 1. `comm -23 {S}/final-fails.txt {S}/baseline-fails.txt` → empty. 2. secret audit: `git -C {W} diff {base}
  -- . | grep -E 'sk-|eyJ|Bearer [A-Za-z0-9]'` → empty. 3. commit exists.
- problems: new failure → regression, stop.
- escalation: user — "new failure since baseline: <names>".
- failure: nothing merged.
- returns: n/a

### Step 3.3 — Integrate
- runs in: main session (user question, AGENTS.md 7.5)
- action: run
- target: `git -C {R} merge --ff-only feat-pi-live-providers` (or `--no-ff`, per the user's answer) then `git -C {R} push origin main`
- content: ask "merge into local main and push (recommended), or push the branch for a PR?"
- depends on: 3.2
- gates: 1. `rev-list --left-right --count origin/main...main` → `0 0`.
- problems: push rejected → fetch, report, never force.
- escalation: user.
- failure: unmerged branch; retained in the table until merged.
- returns: n/a

### Step 3.4 — Residue
- runs in: main session (destructive deletes, AGENTS.md 4.7)
- action: delete
- target: disposable daemon pid (`kill -TERM`; `kill -0` fails; `lsof -nP -iTCP:{port}` empty); its logs
  `{R}/.cache/logs/*-{pid}-*` listed by name then deleted by name (memory #8070); `{R}/.cache/locks/` entries newer
  than the marker and not present in `before.txt`; `git -C {R} worktree remove {W}`; `git -C {R} worktree prune`;
  `git -C {R} branch -d feat-pi-live-providers`; `{S}`; the plan copy in `~/.opencode/plan/` stays (planning record).
- content: scan after per AGENTS.md 3.10 against `{S}/before.txt`
- depends on: 3.3
- gates: 1. each deleted path `test ! -e` → 0, pasted into the final report. 2. `git -C {R} worktree list` shows only
  `{R}` and `fix-antigravity-cli-wire`. 3. `git -C {R} status --porcelain` → empty.
- problems: a path whose origin is unproven → report with birth/change time, never delete.
- escalation: user — the unproven paths.
- failure: residue left; plan not done.
- returns: n/a
