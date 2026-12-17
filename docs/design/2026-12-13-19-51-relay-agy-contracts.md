# Contract test cases: ported agy parts

The ported request builder (provider) must satisfy the assumptions of each dialect consumer without substituting
an end-to-end test. Owner of both sides: the proxy. Contract digest bound at plan step 1 from the control-points
record and the ported builder's first green run.

## Consumer/provider compatibility ledger

Consumer expectations are authored from the measured client behavior
(`docs/reference/2026-12-13-12-42-client-relay-control-points.md`, probes 1–8); provider candidates are outputs
of the ported parts.

| Provider candidate | Consumer expectation | Verification result required | Release decision |
|---|---|---|---|
| Ported `GenerateContent` envelope for a text turn | Gemini codec accepts; text round-trips exactly | Fixture answer equals the measured client answer byte for byte | Compatible |
| Ported envelope with `thinkingBudget` | Value is the catalog's number verbatim (law: catalog-exact) | Recorded-facts: numeric equality against `docs/reference/2026-12-13-12-42-client-relay-shapes/agy.json`; no committed artifact carries the proto bytes (`memdump.bin` `d64816d3…` is header-only, `agy-turn.md` "Byte boundary") | Block any derivation or default |
| Ported trajectory labels + requestId + step counter | Labels match the measured sequence; requestId shape holds | Cadence byte-proven from `probe3.log` (`356fc982…`, 1) and `probe4.log` (`72a14320…`, 2) GenerateContent round trips; labels recorded-facts (`relay-trajectory.ts`) | Compatible |
| Ported `thoughtSignature` capture/replay | Unsigned Gemini calls dropped with their results | Negative fixture: unsigned call yields no answer | Block silent unsigned send |
| Ported tool-call envelope (sequential + multi) | Tool calls arrive with stable ids; results feed back | Census byte-proven from `probe6.log` (`950196b4…`, 3 GenerateContent round trips × recorded 4/14 signature = 12/42) | Compatible |
| Ported media envelope | File bytes travel in trip-2 request | Round-trip shape byte-proven from `probe7.log` (`ee166138…`, 2 trips); PNG header `89504E47` recorded-facts (`agy-turn.md` media capture, not carried by any artifact) | Compatible |
| Ported `fetchAvailableModels` list | Catalog builder maps every entry; image/tab families keep their flags | Catalog diff against the measured 18-model list is empty | Block silent model drop |
| Builder output for binary input with `tools.opencode.` + `tools.agy.` | Both namespaces rewritten per the alias table; request never skipped | Alias-harness fixture: zero skips, both namespaces replaced | Block any skip guard |
| Messages/Chat/Responses translation of the above | Translated envelope equals the native envelope for the parity conversation | Cross-format text/tool equality (feature parity example) | Block divergence |
| Untranslatable field | 400 `unsupported_feature` before any side effect | Contract verifier sees the refusal with zero upstream calls | Block silent drop |

## Measured fixtures

Redacted, measured probe artifacts are committed under `packages/provider-relay-agy/tests/fixtures/measured/`
(Amendment A10). Each is the client's (agy 1.5.29, digest `e204d3bc…`) own runtime log; the conformance test reads
the GenerateContent round-trip count from the HTTP seam rather than from a prose record. Every personal identifier
(one email address, all UUIDs, the operator home path, trace and response ids) is replaced with a stable token; no
committed line or body matches a secret rule. The redaction counts, method and empty exclusion list are in the A10
redaction report.

| File | Origin | SHA-256 | Proves |
|---|---|---|---|
| `probe3.log` | plan-session harness `antigravity-alias-harness/rea-map/probe3.log` | `356fc982a7a52d104a6a74800f4ed8fc264f578cbd783894390d990d5b61b247` | Minimal text turn = 1 GenerateContent round trip; carries a trajectory id (redacted) |
| `probe4.log` | `…/rea-map/probe4.log` | `72a14320547cc06d3e4af803f74d85ae00343182843e8cee60668e324ddf89ad` | Tool turn = 2 GenerateContent round trips |
| `probe5.log` | `…/rea-map/probe5.log` | `0197ecdc4807894662dc9b87651f990f076bc329f5dd8fe7c801eeeb9ac32e67` | Text turn launched with `--effort low` = 1 round trip (the 1.5.29 build has no effort flag; default alias applies) |
| `probe6.log` | `…/rea-map/probe6.log` | `950196b4e8ffb83b04850169695f445a874fa2b537a70b060d1d17c729e29e43` | Two-call turn = 3 round trips → census 12/42 |
| `probe7.log` | `…/rea-map/probe7.log` | `ee166138e431c065d26b1c0d079bac482ee65116710f9cc92b40c063c2361589` | Media turn = 2 round trips |
| `memdump.bin` | `…/rea-map/obs/memdump.bin` | `d64816d3818b1cefc0ec2b2a59859a6cf8a7261ebf2955e61fae7917838e8faf` | `v1_req` message header holds no serialized request bytes (no `thinkingBudget` proto field) |

Rows 2 (numeric `thinkingBudget`) and 6 (PNG header `89504E47`) remain recorded-facts: no committed artifact carries
those bytes, so the fixtures prove their absence or the round-trip shape, not the value. `hits.log` is 0 bytes and is
not committed; the 4/14 per-trip signature is a record (`agy-turn.md`), not an artifact.

## Required data, fixtures and oracles

Bind the control-points record, the shape JSON (with digest), consumer-expectation paths and the supported
version pair (ported-parts revision ↔ measured-binary revision) at plan step 1. Supply the parity conversation,
probe fixtures (answers, hit censuses, byte dumps), invalid field variants and independent expected translated
values. Verify actual candidate builder output against the stored measured expectations; a fake builder alone
cannot prove compatibility. Keep builder setup separate from consumer assertions. Unknown-field policy: the
Gemini cell refuses unknown fields (strict translation); the translators inherit it.

## Isolation and cleanup

Use a run-owned builder state and isolated consumer inbox. Discard owned test turns under the approved policy,
delete builder fixtures and check zero remaining messages and state records. Do not publish candidate contracts
into any shared registry during an unapproved run.

## Required diagrams

`Sequence: ported envelope delivery` (builder, envelope port, dialect consumer; revision labels, valid delivery,
invalid refusal) lives in the interface contract record; referenced here, not duplicated.

## Project-command bindings and binary gates

**Unbound**: the integration owner binds consumer verification and candidate-builder verification commands,
version-pair selectors, working directories, immutable contract inputs and report paths at plan step 1. Pass
means every supported pair passes, incompatible fixtures are detected by the verifier, no unsupported pair is
silently accepted, evidence identifies both artifact digests, and cleanup count is zero; verification commands
exit 0. Map tags to applicable tiers (component for translators, live for the ported fetch, e2e for the turn).

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| host: `2026-12-13-19-51-relay-agy-interface.md` | sequence | Sequence: ported envelope delivery | interface | interface §Required diagrams |
