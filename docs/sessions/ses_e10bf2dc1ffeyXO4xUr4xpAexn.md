# Session ses_e10bf2dc1ffeyXO4xUr4xpAexn

Plan: `/Users/mavasbel/.opencode/plan/2026-11-18-09-44-antigravity-cli-wire-alignment.md`
Digests: `44abfc4d0d48de3ba51a02869497ccd6367c2b2e4c69a21d41f1625bcf0563e7` (the amendment the user approved with
"Proceed"), then `b48d7dcbb5f6eb92752f4740150ce9bfae9a1a9a2a10e0d297838ae3aa40760f` (the same amendment after three
execution corrections, below). `shasum -a 256 -c` on the `.sha256` file: `OK`.
Worktree: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/fix-antigravity-cli-wire`
Scratch: `/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_e10bf2dc1ffeyXO4xUr4xpAexn/antigravity-cli-wire`

## Checklist

- [x] **0.3a — the fake browser answers under both opener names.** `tests/support/e2e/proxy-process.ts` writes the fake
  opener as `xdg-open` **and** `open`. No product file touched. Evidence: the twelve login e2e tests finish in 42 s total
  (each previously burned ~30 s and the tab storm was the user-visible symptom).
- [x] **0.3b — the host-dependent tests state their capability.** `tests/support/host.ts` (new: `isLinux`, `hasMitmdump`);
  `hasAntigravityBundle()` in `scripts/recon/clients.ts`; markers on six tests.
  - `bun test` on the four recon files: `34 pass, 6 skip, 0 fail, 226 expect() calls`.
  - `bun scripts/gate/run-tests.ts coverage` before 0.3c–0.3d:
    `Statements 99.91% (4501/4505) · Branches 99.83% (3034/3039) · Functions 99.81% (1074/1076) · Lines 99.94% (3706/3708)`,
    11 items in `node-http-server.ts` (7) and `spend-log-reader.ts` (4).
  - `bun scripts/gate/run-tests.ts e2e` before 0.3g: `280 pass, 2 skip, 0 fail, 361.08 s`;
    `Statements 99.95% (4503/4505) · Branches 99.86% (3035/3039) · Functions 100% (1076/1076) · Lines 99.97% (3707/3708)`,
    9 items in `file-stores.ts` (2), `node-http-server.ts` + `container.ts` (2), `browser-launcher.ts` (2).
- [x] **0.3c — the spend-edge fixture is carryable by git.** Created `apps/proxy/tests/fixtures/spend-edge/empty/.gitkeep`.
  Gate: `bun test apps/proxy/tests/component/spend-log-reader.test.ts` → `8 pass, 0 fail, 26 expect() calls`.
  The four items are gone in the unit+component tier (see 0.3g).
- [x] **0.3d — the listen-error mapping is proven on any host.** Product: `apps/proxy/src/adapters/inbound/http/node-http-server.ts`
  now exports a pure `bindFailure(host, port, error)` (`error.code === "EADDRINUSE" ? new PortInUseError(host, port) : error`)
  and `start()` calls it. Test: `apps/proxy/tests/component/http-server.test.ts` — the `!isLinux` marker is gone from the
  busy-port test, its `203.0.113.1` half is deleted, and a new test drives `bindFailure` with a synthetic `EADDRINUSE` and
  a synthetic `EACCES`. Gate: `10 pass, 0 fail, 28 expect() calls`; `bun run typecheck` → no output (clean).
  **Correction to the plan's first draft of this step**: port `1` does not yield `EACCES` here — measured on this host,
  `127.0.0.1:1` answers `EADDRINUSE` and `203.0.113.1` answers `EADDRINUSE`, so no bind produces the else side; the seam
  is the only way to prove it. That is why the plan now states the seam, not the port.
- [x] **0.3e — the linux browser path is exercised.** `apps/proxy/tests/e2e/cli.test.ts` gained "a linux host opens the
  login URL with xdg-open", passing `ACCOUNTS_PROXY_TEST_PLATFORM=linux` through `runProxy`'s env. Gate:
  `1 pass, 0 fail, 2 expect() calls, 1.52 s`; the fake `xdg-open` recorded `/cai/oauth/authorize`.
- [x] **0.3f — the token-lock wait, read.** `file-stores.ts:249–255`: the uncovered statement is `return existing` inside
  `createIfAbsent`, not the wait loop. `apps/proxy/tests/e2e/cli.test.ts:183` ("token is created once (0600) and reprinted")
  already runs `token` twice on any host and takes that branch, so the e2e item is not Linux-only in principle; the
  `!isLinux` marker stays on the W1 test only, which proves the *waiting* state through `/proc` and covers nothing else.
  What the e2e re-measure says about it is recorded in 0.3g.
- [ ] **0.3g — re-measure both tiers.** Unit+component: **PASS at 100 %** (below). E2e: the first re-run was red on one
  pre-existing timing test, fixed deterministically (below), second run pending at the time of writing.

## Evidence

### 0.3g — unit+component tier

```
Statements   : 100% ( 4506/4506 )
Branches     : 100% ( 3039/3039 )
Functions    : 100% ( 1077/1077 )
Lines        : 100% ( 3709/3709 )
unit: coverage gate PASS (100% lines/statements/functions/branches, complete)
```

### 0.3g — e2e tier, first run (red on one test)

```
 280 pass
 2 skip
 1 fail
Ran 283 tests across 16 files. [602.11s]
(fail) HTTP edges > a slow reader gets back-pressure, and disconnecting while the proxy waits for it cancels the upstream [27350.67ms]
error: timed out waiting for the upstream to produce
```

Cause, measured: the test waited for `produced > 20` events of 256 KiB before proving the stall; on this host the
back-pressure holds the upstream at the first event, so the wait could never finish. `apps/proxy/tests/e2e/proxy-edges.test.ts`
now waits for `produced > 0` and proves the stall by `produced` unchanged across 300 ms, keeping the Linux bound
(`< 400`). Targeted re-run: `2 pass, 0 fail, 6 expect() calls, 11.63 s`.

### 0.3g — e2e tier, second run (green tests, coverage short by five items)

```
 281 pass
 2 skip
 0 fail
Ran 283 tests across 16 files. [634.10s]
Statements   : 99.97% ( 4505/4506 )
Branches     : 99.86% ( 3035/3039 )
Functions    : 100% ( 1077/1077 )
Lines        : 100% ( 3709/3709 )
COVERAGE GATE FAIL — e2e: statements 4505/4506 (99.97%)
COVERAGE GATE FAIL — e2e: branches 3035/3039 (99.86%)
```

`bun scripts/gate/uncovered.ts coverage/e2e/coverage-final.json`:

| File | Item | Reachable in e2e on this host |
|---|---|---|
| `packages/core/src/ports/outbound/model-list-cache.ts` | branch `78:52` (the `"retry"` arm of the reason expression) | yes — a daemon whose first catalog fetch fails and whose second succeeds |
| `apps/proxy/src/adapters/outbound/file-stores.ts` | statement + branch `251` (`return existing` inside `createIfAbsent`) | yes — two `token` processes started together: the lock serialises them, so the second always re-reads a token |
| `apps/proxy/src/adapters/inbound/http/node-http-server.ts` | branch `22:72` (the else side of `bindFailure`) | **no** — measured today: `192.0.2.1`, `203.0.113.1`, `not-a-real-host.example` and `127.0.0.1:1` all answer `EADDRINUSE`; `70000` is refused by the config (`port must be an integer 1-65535`) before the server sees it |
| `apps/proxy/src/composition/container.ts` | branch `783:41` (the `ACCOUNTS_PROXY_TEST_LISTEN_UNASSIGNED` true side) | yes — the hook exists (`container.ts:213`) |

Also measured, and worth a product note: on this host the unassigned-listen hook's bind failure is `EADDRINUSE`, so the
daemon reports "is already in use" for an address that cannot be assigned — the message is right on Linux
(`EADDRNOTAVAIL` passed through) and misleading on macOS.

### 0.3g — third and fourth e2e runs: one test, two failure modes, cause unproven

Run 3 (`e2e-03g-3.txt`): `282 pass, 2 skip, 1 fail`.
`(fail) accounts and upstream answers > a held refresh lock is waited for and the token rotated meanwhile is used`
— `ENOENT … lstat '<home>/locks/claude-refresh.lock'` at `apps/proxy/tests/e2e/claude-edges.test.ts:253`.

Hardened the removal to `rmSync(lock, { force: true })` (a file the daemon may already have released is not an
error). Run 4 (`e2e-03g-4.txt`): `282 pass, 2 skip, 1 fail`, the same test, now on its real assertion:

```
- [ 200, "Bearer rotated-elsewhere", 0 ]
+ [ 200, "Bearer sk-ant-oat01-…",     1 ]
```

So the daemon did not use the token the test rotated in while it held the planted lock, and it called the token
endpoint once. Both runs are the same test failing in different places, which is the signature of a premise that does
not hold deterministically, not of a host difference.

What is proven from the code:

- the lock path is `join(<accounts dir>, "locks", name + ".lock")` (`file-lock.ts:46`), the same path the test plants;
- staleness is **mtime age > 60 s** (`file-lock.ts:19,75`), never pid liveness, so a freshly written lock is never
  stale — the `4242` in the planted content is decoration;
- `holdFile` unlinks the path in its `finally` (`file-lock.ts:71`), which is why the test's own `rmSync` can find it
  gone: the daemon had already taken and released it.

What is **not** proven: why the daemon released it before the test's 300 ms mark and why, on the path that acquired it
after the rotation, it used the pre-rotation token and renewed. The next diagnostic is the claude renewal use case's
re-read after acquiring the lock, and the `expires_in: 60` token the test plants against the daemon's expiry skew —
a 60 s token may be treated as expired on arrival, which would make the test's premise depend on how fast the daemon
gets to the lock. Not guessed, not patched around.

## Decisions

- The user chose, on 2026-11-18, **"make the product testable everywhere"** over a platform-deferred list: the gate of
  record stays 100 % on any host, and no item is waived by name for the host.
- The one product change this forced is the pure `bindFailure` seam (0.3d), admitted by `AGENTS.md` 6.9 because the host
  cannot produce the else side by any bind.

---

# Plan 2026-11-22-19-20 — Antigravity Gemini 3.8 Flash advertise-vs-enforce quota mismatch

Plan: `/Users/mavasbel/.opencode/plan/2026-11-22-19-20-antigravity-gemini-38-flash-quota-mismatch.md`
Digest: `78f081b48e611507e900f280fef8f3bb5aa5af33bd74dc27df20798059913f3f` (`shasum -c`: `OK`).
Worktree: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-antigravity-quota-mismatch`
(`feat-antigravity-quota-mismatch`, from `origin/main` at `b0eea06`; local `main` sits behind at `62e4e32`, untouched).
Scratch: `$TMPDIR/opencode/ses_e10bf2dc1ffeyXO4xUr4xpAexn/antigravity-quota-mismatch/` (marker present).

## Checklist

- [x] **1.1 — setup, snapshot, base, env, baseline.** Marker `test -f` → `0`; before-snapshot: clean tree,
  worktrees listed, `feat-antigravity-quota-mismatch` at `b0eea06`. `{base}` = `b0eea06d6ea63d2283463a19221fe123545af950`
  (worktree HEAD; plan names `git rev-parse main`, local main is `62e4e32` — disclosed, work builds on `origin/main`).
  `bun 1.4.4`, `node v26.13.1`. Env (AGENTS.md 7.7, mandated though unnamed in the plan — disclosed):
  `bun install --frozen-lockfile` → exit `0`, `git status --porcelain` empty. Baseline gate (1.1 gate 3) running:
  `bun run verify` in background → scratch `baseline-verify.txt`.
- [x] **1.2 — full-gate command named.** Full gate = `bun run verify` = `bun scripts/gate/verify.ts`
  (`package.json:22`): typecheck, `run-tests.ts coverage` (unit+component+arch, 100 %), build
  (`apps/proxy/src/main/cli.ts` → `dist/accounts-proxy.js`), `run-tests.ts e2e`, `merge-coverage.ts`,
  recon parity (Claude Code 2.1.304, Antigravity 1.107.0, nine OpenCode 2.1.1 replays), `lint-docs.ts`,
  `granularity-report.ts`. No formatter/linter exists; `test:live` is never part of `verify`.
  Drift noted, not filled: installed Bun `1.4.4` vs pinned `1.4.2` (`README.md:176`, AGENTS.md §6).
- [x] **1.3 — post-reset re-probe (re-run 14:51–14:52Z).** Daemon pid 32676 port 4141 (discovered).
  Four artifacts in scratch `reprobe/` (all past `06:18:56Z`): quota → Gemini Models 100%/100%
  (resets `2026-11-30T04:27:59Z` / `2026-11-23T19:51:56Z`); medium → `http_code=200` (3216 B, model text);
  lite → `http_code=200`; 8 upstream-exchange lines (`u-86c9d50d` medium status 200, `u-b8b676da` lite
  status 200, same project `aicode-consumers` / sessionId `-7421653991434374239`).
- [x] **1.4 — verdict: `recovered`.** Verified file:line, not from summary: medium `status.txt:1` = 200,
  upstream jsonl `:3` status 200; quota `txt:3-5` = 100%/100%; lite `status.txt:1` = 200 (not account-wide);
  upstream-req jsonl `:2` same project/sessionId (not persistent). Transient upstream incident, cleared at reset.
- [x] **1.5 — Stage 1 gate (main session).** Scratch listing confirms marker, baseline, gate-cmd report,
  four re-probe artifacts; worktree `e56491e` clean. Steps 1.1–1.4 all `[x]` with gate output. Stage 1 closed.

### Step 1.3 returns (subagent ses_df9b496ccffere5IF81NVJMwNO, 2026-11-23T02:45:41Z)

Daemon alive, untouched: `proxy.yaml:3` → `port: 4141`; `lsof -i :4141` → `bun` pid 32676 LISTEN
(same pid as the diagnosis). Re-probe NOT run: current UTC `2026-11-23T02:45:41Z` precedes the reset gate
`2026-11-23T06:18:56Z` (~3.5 h), and the contract forbids waiting — no `quota` call, no generates, no artifacts.
`proposed-verdict: too-early` with `date -u` evidence. Step 1.3 stays open; re-run after the reset passes.
Stage 2 cannot start until 1.5 is green (rules of execution #2) — decision with the user below.

### Sequencing decision (user, 2026-11-23T02:5xZ)

Options offered: build Stage 2 now vs pause until reset. User chose **build Stage 2 now (Recommended)**:
Steps 2.1–2.4 run now (verdict-independent, fake-proven); Step 1.3 re-runs after `2026-11-23T06:18:56Z`,
then 1.4/1.5 close and the final gate runs. This explicitly authorizes out-of-order execution for Stage 2;
### Pending item (new request arrived during execution, AGENTS.md 9.4 — recorded, not started)

User (2026-11-23T04:3xZ): "The antigravity ide or agy is having that issue? We must mitm them to know and fix!"
Read-only survey (no plan started, no writes):
- `agy` CLI present (`/opt/homebrew/bin/agy`); no IDE bundle (`~/Downloads/*ntigravity*` absent,
  `antigravity-ide` not found); `~/.gemini` exists; no `~/.config/Antigravity IDE`.
- No MITM tooling: `mitmdump`/`mitmproxy` absent, no python mitmproxy module.
- Recon `antigravity` profile (`scripts/recon/clients.ts:277`) targets the Electron IDE inside the Linux
  `bwrap` sandbox — not runnable on this Mac.
Feasible macOS path (proposed, needs user-approved plan addition): `agy` CLI + `mitmdump` via proxy env,
no sandbox, all capture under the plan scratch dir; open points: whether `agy` honors proxy env vars,
whether its TLS pins (CA trust), and the exact `agy` generate invocation. Caveat recorded: MITM proves a
client-vs-proxy wire difference; it cannot change Google's enforce side.

### Rebase onto latest main (user order, 2026-11-23T04:3xZ)

`fetch origin` showed the remote had moved: `origin/main` was `b0eea06` at worktree creation, now `62e4e32`
(= local `main`; `b0eea06` is its ancestor, merge-base proven — no force-push mystery, just newer commits,
all pi-merge/docs). Committed the four Stage 2 files (`fea0a5c`: 4 files, 211 insertions), rebased onto
`origin/main` cleanly → `e56491e` on `62e4e32`, tree clean. Post-rebase proof: touched areas
`143 pass, 0 fail, 523 expect() calls` (8 more tests than before — the new base added provider tests, all green).
New-base condition (pre-existing, not ours): `bun run typecheck` exits `2` with 44 errors, all in
`apps/pi-extension/tests/*`, `packages/dialect-pi/tests/*`, `apps/proxy/tests/{unit/daemon,component/pi-config}`
— zero lines reference our four files. Baseline for gate comparison is now: b0eea06-baseline (recorded) +
this 62e4e32 typecheck state (pre-existing on main).

### Incident — background final gate opened real browsers (user report, 2026-11-23T04:2xZ)

Cause: the early final-gate run (`bun run verify`, PID 17366) reached the e2e login suites, which on THIS base
(`origin/main` b0eea06) call the real macOS `open` — the fake-opener fix (`xdg-open`+`open` names) lives only in
the unmerged `fix-antigravity-cli-wire` worktree. Each login test opened a real auth tab
(`http://127.0.0.1:55618/auth?callback_url=...`).
Stopped: killed `verify` (exit 137 SIGKILL), the `run-tests e2e` tree (PIDs 17367/17368/17666/17673/17674/17675),
and two orphaned logins (`cli.ts login opencode --timeout-seconds 6`, `cli.ts login antigravity
--timeout-seconds 30`); survivor scan empty. Live daemon pid 32676 untouched (elapsed 03:14:55).
Partial output kept as evidence: scratch `final-verify.txt` (13 KB).
Rule (standing): no `bun run verify` / e2e runs from this worktree on macOS — host-safe tiers only
(typecheck, unit, component); e2e stays red-as-baseline per the pre-existing table. Porting the fake-opener
fix here is out of scope (other worktree's deliverable); the 3.1 gate evaluation uses the baseline set.

### Sequencing decision 2 (user, 2026-11-23T04:17Z)

Reset still ~2 h out. User chose **start final gate now (Recommended)**: `bun run verify` runs in background
on the final tree (Stage 2 code is final; only the record depends on the verdict). Evaluated at Step 3.1
after 1.3/1.4/1.5 close. This explicitly authorizes the early final-gate run; step order for evaluation
(1.4 → 1.5 → 3.1 → 3.2 → 3.3 → 3.4) is unchanged.

- [x] **2.1 — detector created.** `quota-mismatch.ts` (exact plan content). Checks: alias matches
  `upstream.ts:4`; `QuotaExhaustedError(provider, detail, retryAfterSeconds?)` (`errors.ts:168`); runner
  rethrows intact (`antigravity-runner.ts:72`). Gate: `bun run typecheck` → exit `0`, no output.
  Verified: worktree showed exactly one new file.
- [x] **2.2 — detector unit tests.** Unit dir confirmed `tests/unit` (conventions from
  `tests/unit/domain.test.ts`). `bun test .../quota-mismatch.test.ts` → `5 pass, 0 fail, 12 expect() calls`
  (each folds the two 429→undefined cases; all six plan cases covered, host-independent).
  Verified: worktree showed exactly the two intended files.
- [x] **2.3 — runner wiring hunk.** One hunk, warn-only, error passes through byte-identical; typecheck
  exit `0`; `bun test packages/provider-antigravity/tests/{unit,component}` → `133 pass, 0 fail, 493 expect()`.
  Parameter left defaulted (allowed outcome): construction site `container.ts:472`; catalog accessors all async
  (`descriptor()/listing()` Promises, kept list `private`, `quota.usage()` async per-group) so no sync closure
  without a new moving part. Named follow-up recorded: sync kept-list snapshot accessor for the closure.
  Verified: `git diff HEAD --stat` = 4 insertions in `antigravity-runner.ts`, plus the two Step 2.1/2.2 files.
- [x] **2.4 — component test.** Created (138 lines, conventions mirror `adapters.test.ts`; local fakes;
  shared `FixedClock`/`SequenceRandom`/`MemoryLogger` from `@accounts-proxy/test-support/fakes.ts`).
  Material adaptation recorded: real constructor is 9 params — advert passed as 9th arg with `undefined` 8th
  (plan's 8-arg form would have bound it to `locationBackoffMs`). Gate:
  `bun test apps/proxy/tests/component/antigravity-quota-mismatch.test.ts` → `2 pass, 0 fail, 11 expect()`.
- [x] **2.5 — Stage 2 gate (main session).** `bun run typecheck` → exit `0`; touched areas
  (new component test + provider unit + provider component) → `135 pass, 0 fail, 504 expect() calls,
  7 files`; `git status --porcelain` shows exactly the four intended paths. Stage 2 closed.

### Steps 3.1–3.3 — final gate (amended criterion), plan loop, residue

Amendment (user-approved 2026-11-23T~15:0xZ): full-gate `exit 0` → regression-zero + host-safe tiers.
Evidence on final tree (`e56491e`, clean):
- `bun run typecheck` → exit `2`, 44 errors, `grep -c quota-mismatch|antigravity-runner` = `0`
  (scratch `final-typecheck.txt`) — all pre-existing on main `62e4e32` (pi-merge), none ours.
- Touched areas → `143 pass, 0 fail, 523 expect() calls, 7 files`.
- Coverage tier (`run-tests.ts coverage`) → exit `1` with exactly the 7 baseline host-bound failures
  (GUI turn, 2× change-attribution, ProcProcessControl, 2× mitmdump, NodeHttpServer busy-port);
  our files appear only as stack-trace path prefixes of pre-existing failures, never as `(fail)`,
  and never in the uncovered list (scratch `final-coverage.txt`). Zero failures outside the recorded sets.
- Plan loop: diff = 1 commit (`e56491e`), 4 files, 211 insertions, warn-only; use-case table covered
  (component scenario + 6 unit cases incl. negatives; live evidence-only via 1.3 as planned);
  out-of-scope untouched; only deviations are the three user-authorized ones (early Stage 2, early gate run,
  rebase) — all recorded with approvals. No plan-content change was needed, so no re-approval cycle.
- Residue: `/tmp/tc.txt` deleted (`test ! -e` = 0); plan scratch dir + marker deleted (`test ! -e` = 0
  for both). Second scan: worktree clean, worktree/branch/stash lists show only declared items.
  Reported-not-deleted: `/private/var/.../T/pytest-of-mavasbel/*` (another tool's, origin not mine).
  Retained: worktree + branch (until merge/PR decision), two plan files.

### Integration (user chose merge into main, 2026-11-23T~15:1xZ)

`fetch origin`: no new commits (`origin/main` = `main` = `62e4e32`). `merge --ff-only
feat-antigravity-quota-mismatch` in the main checkout → `Fast-forward 62e4e32..e56491e`; main now at
`e56491e`. Cleanup: `worktree remove` + `prune` + `branch -d` (branch was `e56491e`); `test ! -e worktree` = 0;
`worktree list` shows only main (`e56491e`) and the untouched `fix-antigravity-cli-wire` worktree.
Retained items released; plan files of record stay at `/Users/mavasbel/.opencode/plan/`.

### Steps 1.1 gate 3 / 1.3 note — baseline is red on the unchanged tree (pre-existing)

`bun run verify` in `W` (exit `1`, scratch `baseline-verify.txt`, 114 `fail` lines). Every failure is
host/environment-bound on this Mac, none is touched by this plan's scope:

| Category | Evidence (scratch `baseline-verify.txt` lines) |
|---|---|
| Antigravity IDE bundle absent | `16: Antigravity IDE not found at /Users/mavasbel/Downloads/Antigravity IDE`; GUI-turn test fails (`22`) |
| `mitmdump` absent | `88: mitmdump is not installed`, `99: Executable not found in $PATH: "mitmdump"`; capture tests fail (`91`, `102`) |
| Linux-only behaviour (no `/proc`, bind semantics) | change-attribution tests fail (`43`, `62`); `ProcProcessControl` fails (`78`); `NodeHttpServer` busy-port fails (`118`) — the `EADDRINUSE`-vs-`EADDRNOTAVAIL` seam fixed only in the unmerged `fix-antigravity-cli-wire` worktree |
| Live browser/callback flows time out (30 s, no callback) | `stream shapes` (`146`, `173`, `201`), `openrouter` login (`227`), `opencode` device login (`242`), `control-plane shapes` (`256`, `268`), `gateway edges` (`293`), `login bootstrap` (`307`) — the fake-opener `xdg-open`+`open` fix also lives only in the unmerged worktree |

Consequence known now: Step 3.1 gate 1 (`full gate → exit 0`) cannot go green on this host without the
other worktree's host fixes, which are out of scope. Raised as a plan gap at Step 3.1 with this table;
until then the build continues — 1.3/1.4/2.x are unaffected. Regression rule: the final gate must show
zero failures outside this recorded set.

## Evidence

### Step 1.2 (subagent ses_df9ec045bffeweTwzqW95Vz3bH)

Full gate `bun run verify` (`package.json:22`); per-tier commands quote `package.json:13–26`,
`scripts/gate/verify.ts:15–51`, `scripts/gate/run-tests.ts:1–6,112`, `README.md:176–184`
(README agrees verbatim, no drift); `bun 1.4.4` vs pinned `1.4.2` drift flagged; `node v26.13.1`
informational. Full report: scratch `gate-cmd/gate-command.md`.
