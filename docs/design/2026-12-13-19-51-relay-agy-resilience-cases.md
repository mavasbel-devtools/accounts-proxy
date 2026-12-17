# Resilience cases — AP · relay-agy

Hypothesis: a relay-agy turn never answers a refused request, retries a counted attempt only with an identical
envelope, and recovers without duplicate or fabricated answers. Binds the resilience record
`2026-12-13-19-51-relay-agy-resilience.md` and the interface contract
`2026-12-13-19-51-relay-agy-interface.md`. Approve the replay-seam fault scope before the run (plan step 1).

## Fault experiment matrix

| Fault | Injection boundary and proof | During-fault invariant | After restoration oracle |
|---|---|---|---|
| Positive control | No fault; parity conversation | One answer, four log records | Answer text equals the Gemini-native text |
| Upstream 429 | Replay seam answers 429 + retry-after; controller receipt | Turn ends 429; exactly one counted attempt; no rotation | Retry after the window answers once |
| Reply lost after commit | Upstream commits; response dropped by the fault route | Outcome pending, not assumed failed; identical envelope retained | Reconciliation finds the single attempt; retry answers once |
| Slow upstream | Delay beyond the turn deadline | Caller request ends within budget; no worker growth | Late response cannot create a second answer |
| Corrupt upstream response | Fault route emits invalid bytes | Controlled dependency-data error; zero fabricated bytes | Valid subsequent turn succeeds |
| Unsigned account | Revoke the run session only | 503 naming the fix; zero upstream calls | Sign-in restores the positive control |
| Cancellation | Cancel while the turn is pending | No new attempt after cancellation | Zero staged state; fresh turn succeeds |

## Required data, fixtures and oracles

Supply the parity conversation, approved deadline/retry values, run-owned config and session, independent
upstream-attempt and answer ledgers, controller receipts and synchronized timing. Bind maxima before the run.
Capture attempt counts, caller outcomes and upstream side effects. A timeout alone never proves the upstream did
not count the attempt.

## Isolation and cleanup

Prove containment with an unaffected control provider (`AP · Antigravity`) outside the injected namespace: poll
it during each fault and compare availability/latency against control bounds; no request may inherit the test
fault. The fault controller rejects any selector outside the allowlist without changing routes. A control breach
aborts and triggers restoration. Inject only into the run's replay seam; register restore first. Restore routes,
reconcile owned attempts, stop retries, delete owned fixtures. Verify zero active faults, pending attempts and
owned records; a cleanup failure fails the experiment.

## Result and regression response

Record each fault's start/stop, hypothesis outcome, attempt/answer counts, deadline maxima and recovery
duration. Link sanitized traces. Assign any failed invariant to an owner and corrective scenario; retest only
after a specific fix or corrected input.

## Required diagrams

`Sequence: 429 turn recovery` and `State: relay-agy turn outcome` live in the resilience record; referenced
here, not duplicated.

## Project-command bindings and binary gates

**Unbound**: the resilience owner binds preflight, injection/observation, workload, reconciliation, restoration
and cleanup commands at plan step 1. Pass requires all invariants, attempts/deadlines within bounds, recovery
within objective, duplicate answers 0, unresolved outcomes 0, active faults/residue 0; verifier exits 0 even
when asserting expected application failure. Missing authorized fault route blocks that case, never converts to
a fake live result. These cases never replace coverage/mutation gates.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| host: `2026-12-13-19-51-relay-agy-resilience.md` | sequence | Sequence: 429 turn recovery | resilience | resilience catalog section |
| host: `2026-12-13-19-51-relay-agy-resilience.md` | state | State: relay-agy turn outcome | resilience | resilience top |
