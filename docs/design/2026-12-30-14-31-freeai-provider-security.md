# Security threat model: FreeAI provider

![2026-12-30-14-31-freeai-provider-security](2026-12-30-14-31-freeai-provider-security.drawio.svg)

## Threat-model trigger and boundary

System scope: accounts-proxy daemon on 127.0.0.1, new FreeAI API-key provider, `login freeai` hidden prompt, accounts file, upstream `https://www.freeai.com/api/v1`, existing local proxy token guard, exchange logs and redacted evidence. Actors: local client with proxy token, local attacker without token, operator entering key, FreeAI upstream. Capabilities: attacker can send HTTP to loopback, alter client request body/headers, or attempt to read accessible local files; cannot read OS-protected keychain or unowned files. Assumption awaiting verification: FreeAI serves TLS at the documented origin; no live key is present in the repository. Excluded: FreeAI operator's internal security and unrelated provider secrets.

## Assets and authority

| Asset | Owner | Confidentiality/integrity/availability need | Authorized actors | Trust boundary |
|---|---|---|---|---|
| FreeAI API key in accounts.json | Operator / OS account | Confidential; integrity critical; availability for calls | proxy and operator only | hidden prompt -> accounts store -> outbound Authorization header |
| Proxy bearer token | Operator | Confidential; integrity critical | local clients with token | client -> proxy loopback route guard |
| User prompts and model answers | Operator / FreeAI recipient | Confidential transit; integrity and fidelity | authorized client, proxy, FreeAI | client -> proxy -> FreeAI TLS |
| Model catalog | FreeAI / proxy cache | Integrity; availability fallback | proxy and clients | FreeAI response -> parser -> client response |
| Exchange logs and captures | Operator | No secret or personal identifiers | operator and proxy redaction | process memory -> logs/docs |
| Local accounts file integrity | Operator | Integrity under concurrent writers | locked writers only | write lock -> atomic rename |

## Attack paths and controls

| Threat | Preconditions/capability | Entry-to-asset path | Prevent/detect/respond control | Residual risk | Verification scenario |
|---|---|---|---|---|---|
| Key leak in command line or env | local process listing access | operator invocation | hidden `GatewayKeyLogin` prompt; normalize rejects whitespace; never read env/argv key | shell history not written by prompt | CLI contract negative; `S-FREEAI-LOGIN` |
| Unauthorized local call uses stored key | local attacker without proxy token | loopback route -> provider -> upstream | existing proxy token constant-time guard before route; denied before key read/upstream | local process with same OS user can read 0700 cache if permissions broken | abuse cases; existing auth tests |
| Key echoed in error/log/body | key typo or upstream 401 body | key check -> error/log | `ProviderAuthRequiredError` redacts key; exchange log sanitizes Authorization; tests assert key absent | upstream may echo key? proxy redacts logs; inspect response policy | abuse secret scan |
| Malicious vendor model JSON | compromised upstream or MITM | `/models` -> parser -> config/client | strict parser accepts only bounded typed fields; malformed root throws; row invalid skipped; timeout and cap | large response bounded by transport/body size | unit malformed/boundary; e2e malformed |
| Secret in committed capture/docs | contributor copies live response | evidence -> git | capture from public docs only, redaction manifest scan; no live key in tests | public docs may contain names only | redaction/lint gate |
| Cross-provider key misuse | wrong provider auth path | FreeAI provider -> account store | key login scoped provider `freeai`; account owner lookup; no reading other provider credentials | existing accounts model; no new alias | unit/composition tests |
| Request smuggling / header injection | client sends hostile headers | inbound request -> upstream | shared gateway forwards only documented accepts/headers and constructs fixed auth/content-type; model body parsed/replaced | existing proxy behavior | e2e header tests |
| Upstream denial or rate limit increased bill/abuse | client sends many calls | proxy -> FreeAI | shared transport timeout and body limits; no automatic rotation or retry loop | user controls local clients | component timeout/e2e 429 |

![2026-12-30-14-31-freeai-provider-security-sequence-key](2026-12-30-14-31-freeai-provider-security-sequence-key.drawio.svg)

## Privacy note

No new personal-data fields, storage, retention or inference are added by this change. The proxy already forwards caller-provided conversation content to user-enabled providers; adding FreeAI makes FreeAI one more user-enabled outbound recipient when the operator explicitly enables it. The operator's FreeAI account and privacy terms govern FreeAI; the project records this as a documentation fact, not a legal conclusion. Reviewer for privacy questions: user. If future scope adds telemetry, derived user profiles or new logs outside the existing exchange-log policy, load `coding-trust` privacy templates before implementation.

## Abuse-case gates

Unbound until plan. Planned bindings: focused unit/component secret-redaction and malformed-input tests; proxy e2e unauthorized request test; key not present in any changed/created file scan; `bun run verify` and `bun run lint:docs`. Expected: legitimate login/chat succeeds; unauthorized request gets existing proxy auth rejection with zero upstream calls and zero key reads; malformed vendor JSON yields controlled failure; secret scan findings 0. Retain sanitized evidence only.

![2026-12-30-14-31-freeai-provider-security-abuse-cases](2026-12-30-14-31-freeai-provider-security-abuse-cases.drawio.svg)

![2026-12-30-14-31-freeai-provider-security-abuse-cases-sequence-deny](2026-12-30-14-31-freeai-provider-security-abuse-cases-sequence-deny.drawio.svg)

## Negative requirements

Test missing/invalid proxy token, malformed Authorization, wrong provider key, malformed JSON, oversized model body if transport cap exists, upstream timeout/cancellation, upstream 401/403/429, and local hand edit of accounts file during login (existing lock/read-modify-write). Never print a real key; use `freeai-test-key` only. No credentials or private attack evidence in committed artifacts.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-security.drawio | context | Context: FreeAI credential trust boundaries | none | top |
| 2026-12-30-14-31-freeai-provider-security-sequence-key.drawio | sequence | Sequence: FreeAI API key login | none | section |
| 2026-12-30-14-31-freeai-provider-security-abuse-cases.drawio | context | Context: FreeAI abuse-case boundaries | none | section |
| 2026-12-30-14-31-freeai-provider-security-abuse-cases-sequence-deny.drawio | sequence | Sequence: denied FreeAI access | none | section |
