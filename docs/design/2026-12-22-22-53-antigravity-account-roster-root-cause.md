# Root-cause analysis — antigravity account roster

## Reproducible issue and root-cause record

Defect report: `antigravity` and `relay-agy` do not show the Gemini Neon, Helium, Carbon, Hydrogen high/medium/low/
xhigh variants and the two orchestrator models visible in `agy` and the Antigravity UI. Expected: the proxy exposes
the same account roster as the client for the signed-in account. Actual: after the shared account alias and operator
sign-in, the proxy's active epistelabs account still returned 18 models while `agy models` reported 23. Revision:
main at `b770f8e`; host macOS; proxy data `.cache/`; secrets removed from all evidence. Affected use cases:
`uc-roster-refresh` and the shared account capability. Excluded: replacing the pinned IDE client profile, editing
`agy` or the Antigravity UI, reading another tool's credential file.

### Minimal reproduction

1. In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`, `bun run proxy account list relay-agy` → exit 0, prints
   the antigravity accounts (shared-store alias fixed in Step 2).
2. `bun run proxy account list antigravity` → one active account, the epistelabs account (masked).
3. `bun run proxy models antigravity` and `bun run proxy models relay-agy` → 18 models (before Step 5); after
   account alignment the count did not change.
4. `/Users/mavasbel/.local/bin/agy models` → 23 ids; `agy` captures show its request carries
   `User-Agent: antigravity/cli/1.6.3 (aidev_client; os_type=darwin; arch=arm64; cl=1050865876; auth_method=consumer)`.
5. Direct `POST https://daily-cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels` with the active
   epistelabs token: the proxy IDE User-Agent returns **18 models**; the exact agy CLI User-Agent returns **40
   models**, including all 23 `agy models` ids and the Neon/Helium/Carbon/Hydrogen/orchestrator ids. The Linux/amd64
   variant of the same CLI string returns 40. Minimal `antigravity/cli/1.6.3` returns 37 and misses
   `gemini-flash-worker-agy`, `gemini-pro-orchestrator`, `gemini-pro-orchestrator-neon`. Adding the agy body
   `{"project":"aicode-consumers"}` or `X-Aicode-Account-Track: consumer` does not change the count; the exact UA
   string is the gate.

Evidence: `docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json` (account capture) and
`docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` (User-Agent capture); both with
checksum sidecars `OK`.

### Hypothesis ledger

| Hypothesis | Predicted observation | Discriminating check | Observed result | Supported/rejected/unknown |
|---|---|---|---|---|
| H1: stale client profile/User-Agent hides models | Changing the User-Agent to newer/headless profiles returns 23 on the proxy account | Nine earlier direct `fetchAvailableModels` calls with varied UA using the proxy token; then exact agy CLI UA and minimal variants | Earlier nine variants returned 18; exact `antigravity/cli/1.6.3 (...cl=1050865876; auth_method=consumer)` returned 40 including all 23; minimal CLI returned 37 missing 3 | Supported with exact CLI UA; earlier rejection was incomplete |
| H2: model list should include the reference catalog | Reference catalog contains the missing ids and adding it fixes the gap | Compare reference catalog (`models.opencode.ai` cache) against Antigravity wire ids and rule M1/M2 | Reference is metadata, lacks Antigravity variant/wire ids and contains non-served models; not an availability source | Rejected as provider list; remains detail metadata only |
| H3: roster is account-scoped; proxy and `agy` use different accounts | Proxy account response has 18; `agy` account response has 23 | Compare account ids from accounts file and `agy` log; same endpoint and query | Account alignment alone did not change the 18-model answer; same active account with agy CLI UA returns 40 | Insufficient as the roster cause; account ownership fix still required for shared admin |
| H4: OAuth client/request metadata also differs | Same account signed into proxy still gives 18 after login | Operator signs proxy into the epistelabs account and refreshes; matrix of UA, body and headers on that same token | Still 18 with IDE UA; 40 with exact agy CLI UA; body/project/track headers do not change the count | Resolved: request User-Agent gate, not OAuth client metadata |
| H5: `relay-agy` has no shared account administration | `account list relay-agy` sees no accounts | Run `bun run proxy account list relay-agy` | `no relay-agy accounts` before Step 2; shared list works after alias | Supported; fixed by `accountOwner` alias |

### Confirmed cause and repair boundary

Two independent defects. The shared administration defect is fixed by `accountOwner` mapping `relay-agy` to
`antigravity`. The remaining roster defect is the upstream `fetchAvailableModels` User-Agent gate: the proxy sends
the IDE User-Agent and receives 18 models, while the exact agy CLI User-Agent receives 40, a superset of the 23
`agy models` ids. Smallest correction: export a measured `MODEL_LIST_USER_AGENT` constant and send it on
`AntigravityApiClient.fetchAvailableModels` only; keep the pinned IDE `USER_AGENT` for streaming and every other
upstream call. No account copy, automatic rotation, or reference-catalog union. Workaround (not a code fix): a
manual request with the CLI User-Agent; not used by the proxy. Side effects: model-list request header changes only;
request body `{}` and URL stay unchanged; no credential or account changes. Constraints: proxy never reads foreign
credentials; the exact string is measured, not guessed; upstream answers may change over time and are recorded in
the capture. Stage 4 operator proof confirms the live result.

### Required diagrams

**Sequence: missing account models**

![2026-12-22-22-53-antigravity-account-roster-root-cause](2026-12-22-22-53-antigravity-account-roster-root-cause.drawio.svg)

**Flowchart: missing model diagnosis**

![2026-12-22-22-53-antigravity-account-roster-root-cause-flowchart-diagnosis](2026-12-22-22-53-antigravity-account-roster-root-cause-flowchart-diagnosis.drawio.svg)

### Reproduction and regression gates

- Reproduction before repair: `bun run proxy models antigravity` and `relay-agy` → 18 models; `agy models` → 23 lines; direct `fetchAvailableModels` with IDE UA → 18 and with exact agy CLI UA → 40 including all 23.
- Post-repair regression: `bun test packages/core/tests/unit/account-roster.test.ts packages/provider-antigravity/tests/unit/client-profile.test.ts packages/provider-antigravity/tests/component/adapters.test.ts apps/proxy/tests/component/account-roster.test.ts apps/proxy/tests/e2e/account-roster.test.ts` in the plan worktree → exit 0; failed assertions 0.
- Measurement checksums: `shasum -a 256 -c docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json.sha256` and `shasum -a 256 -c docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json.sha256` → both exit 0, `OK`.
- Diagram gate: all diagram files pass `box_check.py` and fresh SVG embed checks.

### Negative requirements

Do not confuse the User-Agent gate with the account switch; preserve the pinned IDE User-Agent for every non-model-list
call; do not claim 23 `agy models` ids equal the full upstream 40-id list; do not widen into a live profile/capture
redesign. Test malformed model list, missing access, no active account, boundary and stale roster where relevant.
Retain both measurement captures, review decisions, and Diagrams table.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-root-cause.drawio` | sequence | Sequence: missing account models | none | top |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-root-cause-flowchart-diagnosis.drawio` | flowchart | Flowchart: missing model diagnosis | sequence | after hypothesis ledger |
