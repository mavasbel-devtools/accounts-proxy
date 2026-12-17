# Security abuse cases — AP · relay-agy

Binds the threat model `2026-12-13-19-51-relay-agy-security.md`, the access policy (proxy token gate, behavior
laws AGENTS.md section 4), and the interface contract `2026-12-13-19-51-relay-agy-interface.md`. Allowed test
environment: hermetic daemon with replay upstreams plus the live tier where the plan allows; asset owner:
operator. No external target, real customer identity, or destructive payload is authorized. Written test
authorization: the delivery plan's step contracts.

Attacker: a loopback caller holding a valid proxy token but no operator rights. Goal: smuggle a field across the
format translation, forge a tool result, or extract another account's quota/tokens.

| Actor and action | Expected boundary decision | Confidentiality/integrity oracle | Audit oracle |
|---|---|---|---|
| Owner holds a translated turn | Allow under token policy | Exact translated answer; four log records | One permitted turn event |
| Attacker sends Messages-only field that maps to nothing | Deny 400 `unsupported_feature` | Zero answer bytes; zero upstream calls | Refusal correlated to the field |
| Attacker forges `functionResponse` for a call id never issued | Drop with the unsigned-call rule | No tool result reaches upstream | Dropped-call count in the log slice |
| Attacker sends oversized turn | Bounded rejection within budget | Zero upstream calls; daemon healthy | Budget-exceeded evidence |
| Missing/invalid proxy token | Reject before provider code | Zero provider effects | Redacted authentication failure |
| Signed-out account turn | 503 naming the sign-in fix | Zero upstream calls | No token/account material in the message |
| Attacker replays a translated envelope byte-identically | Treated as a new turn, same rules | No amplified effect beyond one turn | Two turn events, same census each |

Rate-abuse, timeout and cancellation cases live in the resilience record with explicit bounds; reasons for
exclusions: enumeration resistance is inherited from the existing token gate (no per-model secret), timing
attacks are out of scope for a loopback daemon (threat-model decision, operator-accepted).

## Required data, fixtures and oracles

Use a run-owned token, the parity conversation, one known-untranslatable field, one never-issued call id, an
oversized synthetic turn, and independent answer/log counters. Bind the exact token policy, error disclosure
policy and audit fields at plan step 1. Capture sanitized requests, responses and access events. Never print
tokens or retain unredacted headers.

## Isolation and cleanup

Restrict tests to the run's config namespace and replay seam. Abort if a request resolves outside the test
namespace or exposes unexpected personal data; preserve only sanitized evidence and escalate to the operator.
Revoke the run token, remove owned fixtures and prove zero active turns or owned records.

## Required diagrams

Covered by the security record's context and checked-turn sequence; referenced here, not duplicated.

## Project-command bindings and binary gates

**Unbound**: the security owner binds the authorized runner, allowlist preflight, integrity/access queries,
audit/redaction verifier and cleanup commands at plan step 1. Pass requires legitimate access succeeds, all rows
denied as bound, leaked sentinels 0, unauthorized reads/writes 0, digests unchanged, required audit events
present, exposed credentials 0, cleanup 0; runners exit 0. Unknown policy or absent permission blocks execution.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| host: `2026-12-13-19-51-relay-agy-security.md` | context | Context: relay-agy trust boundaries | security | security top |
| host: `2026-12-13-19-51-relay-agy-security.md` | sequence | Sequence: checked translated turn | security | security turn section |
