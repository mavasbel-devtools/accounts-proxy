# E2E negative cases: relay-agy

Safe failure and recovery for the picker + turn journey through the real entry point, composition root and
dependencies. Binds the e2e record `2026-12-13-19-51-relay-agy-e2e.md` and the failure policy
(`UnsupportedFeatureError` / `ProviderDisabledError`, `packages/core/src/domain/errors.ts`).

## Failure campaign: relay-agy turn

| Fault at boundary | Injection and evidence | User-visible oracle | State and recovery oracle |
|---|---|---|---|
| Positive control | Valid minimal Gemini turn, signed-in account | Exact model answer, four log records | One upstream request, one answer |
| Invalid input | Malformed body for the declared format | Controlled contract rejection, no stack | Zero upstream calls; valid correction succeeds |
| Untranslatable field | Messages-only field without `x-proxy-lossy` | 400 `unsupported_feature` naming the field | Zero answer bytes; nothing staged |
| Lossy allowed | Same field with `x-proxy-lossy: 1` | Answer plus `x-proxy-dropped` report | Dropped set exactly reported |
| Missing access | No proxy token | Denied before any provider code | Zero upstream calls, zero log records for the turn |
| Unsigned account | Valid turn, account signed out | 503 naming the sign-in fix | Zero upstream calls; sign-in restores success |
| Disabled provider | `relay-agy` disabled mid-run | 503 `ProviderDisabledError` | Other providers answer normally |
| Upstream 429 | Replay seed answers 429 with retry-after | Surfaced 429 with retry-after, no rotation | Retry after the window succeeds once |
| Upstream timeout | Delay beyond the bound deadline | Bounded failure, safe retry affordance | Retry creates exactly one answer; no duplicate turn |
| Cancellation | Cancel while the turn is pending | Cancelled state, no later success | No active turn; committed upstream effects reconciled by policy |

Each omitted failure mode needs a documented reason, not an empty row (none omitted).

## Required data, fixtures and oracles

Supply the parity conversation, the known-untranslatable field, approved deadline/retry values, a run-owned
config and identity, independent upstream/log inventory, and fault receipts proving when each fault took effect.
Bind entry-point, composition-root, failure-policy and fault-route paths at plan step 1. Use real dependencies
with authorized fault controls (replay seams + live tier); a port fake is not e2e evidence. Staging policy: the
provider stages nothing durable; cleanup deadline is end of run.

## Isolation and cleanup

Limit faults to the run's config namespace and replay seam. Register restoration before injection; a failed
restoration stops further cases. Restore config/routes, cancel turns, delete owned log slices and verify the
positive control again. Cleanup proves zero active faults, turns and owned records; preexisting data unchanged.

## Required diagrams

Covered by the product tree's chat sequence (fault, containment, retry branches drawn there); the resilience
record adds `State: relay-agy turn outcome` with pending, answered, refused, failed and cancelled states.

## Project-command bindings and binary gates

**Unbound**: the e2e/fault owner binds exact baseline, injection, fault-observation, negative-runner, restoration
and inventory commands at plan step 1. Pass requires control succeeds before/after, every rejection asserted by
a runner exiting 0, side effects exactly matching, no late completion, restored-fault count 0, residue 0,
granularity missing 0. Negatives run inside the host E2E suite's own measurement (100% E2E-only line + branch,
100% E2E-only mutation); they supply failure evidence and never replace those gates.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| host: `2026-12-13-19-51-relay-agy-product.md` | sequence | Sequence: relay-agy chat turn | product | product §Required diagrams |
| host: `2026-12-13-19-51-relay-agy-resilience.md` | state | State: relay-agy turn outcome | resilience | resilience §Required diagrams |
