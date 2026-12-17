# Fault containment and recovery — AP · relay-agy

![2026-12-13-19-51-relay-agy-resilience-state-turn](2026-12-13-19-51-relay-agy-resilience-state-turn.drawio.svg)

## Resilience trigger and failure boundary

New dependency behavior (ported builder, translators, ported model fetch) over existing transports. Critical
journeys: translated turn; picker. Recovery objectives: a refused turn ends clean with nothing staged (no
data-loss objective beyond the turn itself — the provider stages nothing durable); a 429 recovers at the next
window. Blast radius: one turn; a fault never touches other providers, the accounts file, or the operator's
config. Excluded faults: host compromise, operator config corruption (existing startup validation owns it),
upstream permanent shutdown (operator decision, not recovery). Operations/runbook authority: none new — the
daemon's existing behavior; model-list keep-rules M1–M6 are the data-lifecycle authority for the cache.

## Fault-response catalog

| Fault and injection point | Detection signal/deadline | Containment | User-visible degradation | Recovery/compensation | State invariant |
|---|---|---|---|---|---|
| Upstream 429 at turn send | 429 + retry-after within the turn deadline | Turn ends 429; no rotation, no second provider | Caller waits and retries | Retry after the window builds an identical envelope | Exactly one counted attempt per try |
| Upstream timeout | Deadline bound (existing budget) | Turn ends bounded; cancellation propagates | Safe retry affordance | Retry creates exactly one answer | No duplicate turn from one request |
| Malformed upstream response | Codec parse failure | Controlled dependency-data error, no fabricated answer | 502-class controlled failure | Valid subsequent turn succeeds | Zero fabricated bytes |
| Account signed out mid-run | Session renewal rejects | Turns 503 naming the fix | Picker still lists; turns refuse fast | Sign-in restores success | Zero upstream calls while unsigned |
| Provider disabled mid-run | Config reload | Turns 503 `ProviderDisabledError` | Other providers unaffected | Re-enable restores | Zero cross-provider effect |
| Ported model-fetch failure | Fetch error at refresh | Kept list keeps serving; background retry | Picker slightly stale, never empty | Next refresh restores | List never empties on a failed fetch |
| Upstream schema drift (re-pin needed) | Contracts-record diff non-empty | Affected mappings refuse 400 until re-pinned | Explicit refusal, never silent mistranslation | Re-pin + fixtures green restores | No silent divergence, ever |
| Restart during a turn | Process exit | Nothing staged, so nothing to reconcile | Caller retries the turn | Fresh turn succeeds | Zero orphan state |

Timeout budgets, cancellation propagation, retry ceiling/backoff, and queue bounds: inherited from the daemon
and list-cache base; no new process/store/cache/queue exists to justify. Restoration order: turn path needs no
restoration (stateless); list cache restores itself on the next refresh. Manual intervention: sign-in and
re-pinning only.

## Safe drill design

Isolated environment (run-owned config + replay seam), synthetic conversation, injection by the authorized fault
routes of the e2e suite, abort on scope breach, observer via the exchange log, cleanup proving zero active turns
and owned records. A handled fault (specified refusal) is distinguished from an unnoticed failed dependency
(missing log record) by the four-record audit. Observability owner: the daemon's existing usage/record logs.

## Required diagrams

Main state (`State: relay-agy turn outcome`: pending, answered, refused, failed, cancelled; guards, deadlines,
no-late-success — embedded top) plus the 429 recovery sequence (embedded below) plus a context of blast-radius
boundaries (embedded below). The unsigned and drift-refusal paths share this state's `refused` exit and the
hosted envelope sequence's `alt` frame.

![2026-12-13-19-51-relay-agy-resilience-state-turn](2026-12-13-19-51-relay-agy-resilience-state-turn.drawio.svg)

![2026-12-13-19-51-relay-agy-resilience-sequence-429](2026-12-13-19-51-relay-agy-resilience-sequence-429.drawio.svg)

![2026-12-13-19-51-relay-agy-resilience-context](2026-12-13-19-51-relay-agy-resilience-context.drawio.svg)

Gates (2026-12-14): box-check `ok` on all three (7/4/5 boxes); freshness content-count 1 on all three;
main-session PNG inspection of state + 429 confirmed guards, `[no rotation]`, and clean routing.

## Fault-injection gates

Bind at plan step 1: injection, invariant/reconciliation, recovery-timing, and cleanup commands (exact commands
then). Require runner exit 0, every injected fault detected, bounds respected, zero duplicate/lost effects
beyond the objectives above, recovery within limit. Missing checks block execution.

## Negative requirements

Partial response, outage, exhausted retries, failed compensation (nothing to compensate — stateless), restart
during recovery, stale/duplicate delivery, denied access, timeout, and cancellation are all in the catalog. No
infinite retry, no silent data loss, no uncontrolled blast radius, no unsafe production injection.

## Evidence and review

Template source: `/Users/mavasbel/.config/opencode/templates/designs/documents/quality/resilience.md`; this
destination: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-13-19-51-relay-agy-resilience.md`.
Cases companion: `2026-12-13-19-51-relay-agy-resilience-cases.md` (next). Review: Plannotator decision pending.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `2026-12-13-19-51-relay-agy-resilience-state-turn.drawio(.svg)` | state | State: relay-agy turn outcome | none (main) | top |
| `2026-12-13-19-51-relay-agy-resilience-sequence-429.drawio(.svg)` | sequence | Sequence: 429 turn recovery | resilience | diagrams section |
| `2026-12-13-19-51-relay-agy-resilience-context.drawio(.svg)` | context | Context: relay-agy blast radius | resilience | diagrams section |
