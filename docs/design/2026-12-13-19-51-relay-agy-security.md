# Security threat model — AP · relay-agy

![2026-12-13-19-51-relay-agy-security-context](2026-12-13-19-51-relay-agy-security-context.drawio.svg)

## Threat-model trigger and boundary

New provider id, new request builder, new translators, new config block. Scope: the daemon's turn path for
`ap-relay-agy/*` models. Actors: caller with proxy token; operator with config/account access; upstream Google
API. Attacker capabilities: full control of caller request bytes, no proxy token forgery (constant-time compare),
no operator privileges. Deployment evidence: daemon binds 127.0.0.1 only, token in 0600 `token.json` (behavior
laws, AGENTS.md section 4). Assumptions awaiting verification: none new — TLS, token compare, and file modes are
existing mechanisms this provider inherits. Excluded systems: the operator's Google account management (existing
login flow), the `agy` binary itself (not present at runtime), other providers.

## Assets and authority

| Asset | Owner | Confidentiality/integrity/availability need | Authorized actors | Trust boundary |
|---|---|---|---|---|
| Google OAuth tokens (`accounts.json`, 0600) | Operator | Confidential; leak grants quota spend | Daemon only, locked read→change→write | Never leaves the host; never logged |
| Proxy token (`token.json`, 0600) | Operator | Confidential; leak grants local turns | Caller presenting it; daemon comparing | Loopback only |
| Caller conversation content | Caller | Confidential in transit/logs; translated faithfully | Caller; daemon turn path | Redaction rules apply to stored exchanges |
| Ported request builder output | Proxy | Integrity; malformed bytes waste quota or misroute tools | Builder only | Upstream TLS (existing) |
| Model catalog cache | Proxy | Integrity; poisoned list misroutes models | List cache writer | Same keep-rules as all lists |

## Attack paths and controls

| Threat | Preconditions/capability | Entry-to-asset path | Prevent/detect/respond control | Residual risk | Verification scenario |
|---|---|---|---|---|---|
| Unauthenticated turns | Attacker reaches loopback | Request without/without bad token | Existing token gate denies before provider code | None new | Abuse: missing/invalid token |
| Cross-format field smuggling | Attacker crafts Messages field that mistranslates into a privileged Gemini field | Translator maps attacker bytes into the envelope | Strict translator: unlisted mappings refuse 400; fixtures pin every mapping | Translator bug (covered by contract ledger + mutation) | Abuse: smuggled field + contracts ledger |
| Tool-call injection via translation | Attacker forges tool ids across formats | Translated envelope carries forged `functionResponse` | Id linkage checked at translation; unsigned calls dropped with results (ported law) | None beyond existing tool trust | Abuse: forged tool result |
| Unsigned-account bypass | Attacker calls relay-agy with no account | Provider path with unusable session | `ProviderDisabledError` 503 before any upstream call | None | Abuse: unsigned turn |
| Oversized input | Attacker sends huge turn | Builder allocates per input size | Existing size/timeout budgets bound the turn | Same as all providers | Abuse: oversized turn |
| Quota burn | Attacker with token spams turns | Repeated accepted turns | Same as all providers: surfaced 429, no rotation; operator revokes token | Token-holder abuse (accepted, operator-owned) | Resilience: 429 campaign |
| Catalog poisoning | Attacker writes the cache file | Picker reads poisoned list | Cache file in 0700 data home, operator-only writes; refresh overwrites | Operator-host compromise (out of scope) | None (excluded system) |

Authentication: existing proxy token. Authorization: token ⇒ may call any enabled provider (existing model).
Input validation: strict translators + contract fixtures. Secrets: unchanged stores, no new rotation. Audit: the
four-record exchange log. Resource limits: existing budgets. Escalation: 429/503 surface, operator acts.

## Required diagrams

Main context (actors, assets, entry points, flows, trust boundaries, control locations, embedded top) plus
one sequence per sensitive use case (translated turn with checks-before-effects; denied unsigned turn, embedded
below).

![2026-12-13-19-51-relay-agy-security-context](2026-12-13-19-51-relay-agy-security-context.drawio.svg)

![2026-12-13-19-51-relay-agy-security-sequence-turn](2026-12-13-19-51-relay-agy-security-sequence-turn.drawio.svg)

Gates (2026-12-14): box-check `ok` on both (6/6 boxes, every edge labeled); freshness content-count 1 on both.

## Abuse-case gates

Bind at plan step 1: auth tests, malformed-input tests, secret-scan, translator-mapping tests (exact commands
then). Require exit 0, every path above controlled or risk-approved, zero secret findings, denied attempts with
zero unauthorized effects. Missing checks block execution.

## Negative requirements

Absent/expired token, unsigned account, forged tool ids, smuggled fields, oversized input, timeout, and
cancellation are all tested (abuse + negatives records). No credential or private attack evidence in public
artifacts; only sanitized evidence retained.

## Evidence and review

Template source: `/Users/mavasbel/.config/opencode/templates/designs/documents/governance/security.md`; this
destination: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-13-19-51-relay-agy-security.md`.
Abuse scenarios: `2026-12-13-19-51-relay-agy-abuse.md` (companion, next). Review: Plannotator decision pending.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `2026-12-13-19-51-relay-agy-security-context.drawio(.svg)` | context | Context: relay-agy trust boundaries | none (main) | top |
| `2026-12-13-19-51-relay-agy-security-sequence-turn.drawio(.svg)` | sequence | Sequence: checked translated turn | security | diagrams section |
