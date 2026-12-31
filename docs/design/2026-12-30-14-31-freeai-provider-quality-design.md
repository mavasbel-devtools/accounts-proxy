# Quality design: FreeAI provider

![2026-12-30-14-31-freeai-provider-quality-design](2026-12-30-14-31-freeai-provider-quality-design.drawio.svg)

## Quality-attribute scenarios

| Source of stimulus | Stimulus | Environment | Affected artifact | Required response | Response measure |
|---|---|---|---|---|---|
| Operator | Valid key at hidden prompt | normal | FreeAiKeyLogin and accounts store | Prompt hidden; GET /models Bearer check; one account write; exit 0 | one account; exit 0; zero key echo |
| Client | Models request with no key | normal | GatewayModelList / FreeAiCatalogSource | Builtin list returned; no upstream call | exact builtin ids; upstream calls 0 |
| Client | Models request with key | normal | FreeAiCatalogSource / GatewayModelList | Live `/models` parsed and cached | exact ids and limits; request headers exact |
| Upstream | models endpoint 500 or malformed JSON | degraded | FreeAiCatalogSource / GatewayModelList | Kept previous valid list or builtin; error logged | response still 200 with kept/served list; failure log count 1 |
| Client | Unsupported format to FreeAI | normal | GatewayProvider | 400 unsupported_feature | upstream calls 0 |
| Upstream | 401, 403, 413, 429 with Retry-After, 502, 503, 504 | degraded | GatewayProvider | Pass status, body and documented headers; no fallback | exact status/header/body; alternate calls 0 |
| Client | Streaming response with late error event | degraded | GatewayProvider | Preserve status, content-type and event bytes/order | exact event sequence; no synthetic retry |
| Client | opencode/pi config request | normal | dialect-opencode and dialect-pi | Enabled FreeAI provider models included | exact provider/model entries; disabled omitted |
| Attacker/local caller | Missing or wrong proxy token | normal | proxy route auth guard | Deny before key read or upstream call | 401/403 per existing access policy; upstream calls 0; key bytes not read |

![2026-12-30-14-31-freeai-provider-quality-design](2026-12-30-14-31-freeai-provider-quality-design.drawio.svg)

## Test strategy and tier boundaries

| Tier and directory | Unit of proof | Dependency rule | Required negative coverage | Execution order |
|---|---|---|---|---|
| unit: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-freeai/tests/unit` and regression tests beside changed core files | `parseModels`, builtin catalog, spec constants, key identity helper and core provider identity branches | in process, no I/O; fixed literals | malformed root, missing/empty id, free false, non-string fields, total caps, missing capabilities, duplicate/unknown values | drafted first; executed before implementation for red, green after |
| component: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-freeai/tests/component` | provider feature through inbound provider port and real adapters with fake transport/key session/state | fakes at HTTP transport, key session, state | missing key, 401/403, malformed JSON, unsupported format, upstream errors, timeout/cancellation where transport supports | drafted first; with feature |
| live: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-freeai/tests/live` | real FreeAI API round-trip | real key required; no repository live suite exists for gateways | invalid key, missing access, model list refusal, chat refusal/timeout if authorized | operator-only; unverified until user provides key |
| E2E: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/tests/e2e` | real daemon composition root with replay upstream and isolated home | no fakes in production path; replay upstream via GATEWAYS seam only | login invalid key, missing key, malformed/list failure, unsupported format, upstream errors, stream error, disabled config | drafted before implementation; executed last through real composition root |

Fixtures and isolation: synthetic key, deterministic JSON fixtures and SSE fixtures with provenance to the FreeAI capture; each test gets a fresh temp home; E2E uses the existing proxy process helper and normal exit path; live never touches repository accounts without an authorized test account.

![2026-12-30-14-31-freeai-provider-quality-design-flowchart-test-order](2026-12-30-14-31-freeai-provider-quality-design-flowchart-test-order.drawio.svg)

![2026-12-30-14-31-freeai-provider-quality-design-flowchart-traceability](2026-12-30-14-31-freeai-provider-quality-design-flowchart-traceability.drawio.svg)

## Scenario-to-test traceability matrix

| Capability/use case | Scenario tag/name | Positive/negative kind | Required tiers | Suite/test path | Environment variant | Gate/result evidence |
|---|---|---|---|---|---|---|
| Sign in key | `S-FREEAI-LOGIN-POS` | positive | unit, component, E2E | `packages/provider-freeai/tests`, `apps/proxy/tests/e2e/freeai.test.ts` | hidden prompt, fake transport | focused bun test + e2e report |
| Sign in key | `S-FREEAI-LOGIN-NEG-MISSING`, `S-FREEAI-LOGIN-NEG-REFUSED` | negative | unit, component, E2E | same | empty/401/403 | same |
| Catalog | `S-FREEAI-CATALOG-STATIC`, `S-FREEAI-CATALOG-LIVE` | positive | unit, component, E2E | `packages/provider-freeai/tests/{unit,component}`, `apps/proxy/tests/e2e/freeai.test.ts` | no key / valid key | same |
| Catalog | `S-FREEAI-CATALOG-NEG-MALFORMED`, `S-FREEAI-CATALOG-NEG-500` | negative | unit, component, E2E | same | malformed/500 | same |
| Chat | `S-FREEAI-CHAT-USE`, `S-FREEAI-CHAT-STREAM-ERROR` | positive | unit, component, E2E | `packages/provider-freeai/tests`, `apps/proxy/tests/e2e/freeai.test.ts` | JSON/SSE | same |
| Chat | `S-FREEAI-CHAT-NEG-FORMAT`, `S-FREEAI-CHAT-NEG-UPSTREAM` | negative | unit, component, E2E | same | unsupported formats/upstream 400,401,403,413,429,502,503,504 | same |
| Client config | `S-FREEAI-CONFIG-OPENCODE-PI` | positive + negative disabled | unit, E2E | dialect unit and `apps/proxy/tests/e2e/freeai.test.ts` | enabled/disabled | same |

Reconciliation rules: scenario tags are unique; every tag appears in required tiers; missing suite, duplicate tag or orphan test fails `bun scripts/gate/granularity-report.ts`. Current counts are `proposed` until the plan binds them; the matrix gate requires reported counts equal enumerated source counts.

## End-to-end use-case proof

Composition root: real proxy daemon started through `apps/proxy/src/main/cli.ts`; dependencies: replay upstream reached through `ACCOUNTS_PROXY_TEST_UPSTREAM_GATEWAYS` (http://127.0.0.1:<replay-port>), isolated `ACCOUNTS_PROXY_HOME`, synthetic accounts file, no port fakes in production path. Journey: (1) start daemon with `freeai` enabled and replay origin; (2) login with valid synthetic key and verify one account; (3) request `/models` and assert exact ids and one upstream `/models` call; (4) send native chat JSON and stream, assert upstream path `/api/v1/chat/completions` or seam-preserved path, headers, model, answer and `x-request-id`; (5) send unsupported format and assert 400 with zero upstream calls; (6) trigger 401/403/413/429/502/503/504 and late SSE error; (7) render opencode and pi configs and check `ap-freeai`; (8) stop daemon normally and assert teardown zero residue. Negative control: a deliberately wrong expected model or status must fail the test.

![2026-12-30-14-31-freeai-provider-quality-design-context-e2e](2026-12-30-14-31-freeai-provider-quality-design-context-e2e.drawio.svg)

![2026-12-30-14-31-freeai-provider-quality-design-sequence-e2e-use](2026-12-30-14-31-freeai-provider-quality-design-sequence-e2e-use.drawio.svg)

![2026-12-30-14-31-freeai-provider-quality-design-sequence-e2e-recover](2026-12-30-14-31-freeai-provider-quality-design-sequence-e2e-recover.drawio.svg)

## Coverage and mutation authority

Assign every changed source file to E2E coverage and mutation scope: `packages/provider-freeai/src/domain/freeai.ts`, `packages/provider-freeai/src/domain/builtin-models.ts`, `packages/provider-freeai/src/adapters/outbound/freeai-adapters.ts`, changed files in `packages/core/src/domain/models.ts` and `model-details.ts`, and `apps/proxy/src/composition/container.ts` wiring diff. E2E line and branch coverage must be exactly 100% with files never loaded counting as 0%; unit+component mutation score must be 100% using the repository runner and unit/component suites together; E2E has no mutation gate. No broad excludes.

![2026-12-30-14-31-freeai-provider-quality-design-flowchart-mutation](2026-12-30-14-31-freeai-provider-quality-design-flowchart-mutation.drawio.svg)

![2026-12-30-14-31-freeai-provider-quality-design-architecture-mutation](2026-12-30-14-31-freeai-provider-quality-design-architecture-mutation.drawio.svg)

## Bound test commands

Unbound in this design; the plan binds exact commands and expected outputs from the worktree:
- unit: `bun test packages/provider-freeai/tests/unit` and focused affected core/dialect tests
- component: `bun test packages/provider-freeai/tests/component`
- E2E: `bun run test:e2e` plus focused `bun test apps/proxy/tests/e2e/freeai.test.ts`
- coverage and merged: `bun run coverage`, `bun run coverage:merged`
- mutation: `bun scripts/gate/mutation.ts --files <changed source files>`
- granularity: `bun scripts/gate/granularity-report.ts`
- whole gate: `bun run verify`
- docs: `bun run lint:docs`
All must exit 0 with the repository's exact gate wording; missing commands remain blocked.

## Negative requirements

Reject green results from skipped/missing tests, mocked production path in E2E, missing coverage of unloaded files, mutation score computed over empty or merged tier scope, live proof claimed from replay, credentials in fixtures/logs, and any behavior translation not supported by the captured FreeAI specification. Retain raw gate reports and unresolved live-key verification with the user.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-quality-design.drawio | architecture | Architecture: FreeAI quality and test composition | none | top |
| 2026-12-30-14-31-freeai-provider-quality-design-flowchart-test-order.drawio | flowchart | Flowchart: FreeAI test order | none | section |
| 2026-12-30-14-31-freeai-provider-quality-design-flowchart-traceability.drawio | flowchart | Flowchart: FreeAI traceability reconciliation | none | section |
| 2026-12-30-14-31-freeai-provider-quality-design-context-e2e.drawio | context | Context: FreeAI e2e evidence boundaries | none | section |
| 2026-12-30-14-31-freeai-provider-quality-design-sequence-e2e-use.drawio | sequence | Sequence: FreeAI e2e chat journey | none | section |
| 2026-12-30-14-31-freeai-provider-quality-design-sequence-e2e-recover.drawio | sequence | Sequence: FreeAI e2e negative journey | none | section |
| 2026-12-30-14-31-freeai-provider-quality-design-flowchart-mutation.drawio | flowchart | Flowchart: FreeAI mutation adjudication | none | section |
| 2026-12-30-14-31-freeai-provider-quality-design-architecture-mutation.drawio | architecture | Architecture: FreeAI mutation scope | none | section |
