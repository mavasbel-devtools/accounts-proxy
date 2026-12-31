# Tier test cases: FreeAI provider

![2026-12-30-14-31-freeai-provider-tier-tests](2026-12-30-14-31-freeai-provider-tier-tests.drawio.svg)

## Unit test cases

Boundary: pure `packages/provider-freeai/src/domain/freeai.ts` functions and constants, builtin list and core model identity mapping; no I/O. Branch ledger:

| Initial input | Event | Exact returned state | Mutation killed |
|---|---|---|---|
| valid FreeAI model list with free true rows | `parseModels` | models in order, id verbatim, formats `["openai-chat"]`, contextWindow/maxOutputTokens mapped, details mapped only from documented fields | removed row filter, changed format id, wrong field names |
| root non-object or missing data | `parseModels` | throws descriptive error; no partial list | removed root validation |
| row free false or missing free | `parseModels` | row skipped; other valid rows remain | removed free guard |
| row missing/empty/non-string id | `parseModels` | row skipped; no invalid model | removed id guard |
| capabilities true/false/absent | `parseModels` | true mapped, false mapped where contract defines unsupported, absent omitted | default-to-false / default-to-true mutant |
| model list with created/context/max missing or invalid | `parseModels` | optional fields omitted; valid rows survive | removed positiveInteger guard |
| frozen FreeAI spec | constant read | `/models` and `/chat/completions` API base, bearer header, x-request-id header, only openai-chat endpoint | changed path/header/format |
| core provider id map | provider identity read | `freeai` display name and reference mapping correct; unknown provider still rejected | removed or wrong map row |

![2026-12-30-14-31-freeai-provider-tier-tests](2026-12-30-14-31-freeai-provider-tier-tests.drawio.svg)

## Unit data, isolation and command bindings

Use literal JSON fixtures and independently written expected objects; fixed clock only if adapter uses one (it does not). Each test creates fresh values; teardown leaves zero tasks/global state. Planned command: `bun test packages/provider-freeai/tests/unit` from the worktree, expected exit 0; mutation files bound in plan. Required diagram: component boundary and sequence below.

![2026-12-30-14-31-freeai-provider-tier-tests-sequence-component](2026-12-30-14-31-freeai-provider-tier-tests-sequence-component.drawio.svg)

## Component test cases

Port script: real `FreeAiCatalogSource`, `FreeAiKeyLogin`, `GatewayModelList` and `GatewayProvider` with fake `HttpTransportPort`, fake key session and fake state, real gateway domain/parser. Cases: valid live models with key; builtin/static list with no key (zero upstream); 401/403 key check fails cleanly; 500/malformed list keeps builtin; refresh uses existing cache policy; provider native chat success with exact URL/body/headers; unsupported format refuses before transport; upstream statuses 400,401,403,413,429 with `Retry-After`,502,503,504 forwarded; stream headers and body untouched; timeout/cancellation propagated by transport port with no swallowed error; disabled provider omitted from provider graph. Assertions record exact fake calls and zero unexpected calls. Planned command: `bun test packages/provider-freeai/tests/component`, expected exit 0. Component joins unit for mutation killing.

## Live test cases

No repository live suite exists for gateway API-key providers; no real key is present. Dependency proof in repository is the committed FreeAI OpenAPI and text capture plus replay E2E. Operator live case (unverified until user provides key): with `freeai` enabled and `login freeai` complete, `GET /models` returns models and one non-streaming chat request answers; invalid key returns 401; record only sanitized ids/statuses. Authorization and credential owner: user. Stop if no key: report live proof blocked/unverified, never substitute a fake and claim live.

![2026-12-30-14-31-freeai-provider-tier-tests-sequence-live](2026-12-30-14-31-freeai-provider-tier-tests-sequence-live.drawio.svg)

## E2E use case

Journey storyboard: daemon start → hidden login (valid synthetic key) → model list → native JSON chat → native stream → unsupported format refusal → upstream error cases → opencode/pi config → normal shutdown. Independent oracles are the FreeAI capture and explicitly expected JSON/SSE/status/header values; files never loaded count 0 for coverage. Negative companion: invalid key login, missing key model list, malformed/500 list, 401/403/413/429/502/503/504, late stream error, disabled client config. Run last through real composition root; teardown asserts zero owned files/processes. Planned command: `bun test apps/proxy/tests/e2e/freeai.test.ts` and full `bun run test:e2e`.

## Per-case tier matrix

| Case | Unit | Component | Live | E2E |
|---|---|---|---|---|
| model parser positive/invalid | required | required | not applicable (pure) | required through catalog |
| builtin static list | required | required | not applicable | required |
| live `/models` with key | constants/header unit | required | operator only | required replay |
| malformed/500 list fallback | parser error unit | required | operator if authorized | required |
| key login positive/invalid/missing | identity unit | required | operator only | required CLI |
| chat native JSON/stream | spec/header unit | required | operator only | required daemon |
| unsupported format | format constants unit | required | required refusal with real key if authorized | required |
| upstream 400/401/403/413/429/502/503/504/SSE error | transport/status mapping unit where applicable | required | operator if authorized | required replay |
| opencode/pi config | identity/mapping unit | not applicable (existing codec) | not applicable | required |

Coverage and mutation rules: unit coverage reported; E2E line and branch 100%; unit+component mutation 100%; granularity zero gaps. All commands are unbound until the plan binds them.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-tier-tests.drawio | architecture | Architecture: FreeAI component test boundary | none | top |
| 2026-12-30-14-31-freeai-provider-tier-tests-sequence-component.drawio | sequence | Sequence: FreeAI component test use case | none | section |
| 2026-12-30-14-31-freeai-provider-tier-tests-sequence-live.drawio | sequence | Sequence: FreeAI live dependency notebook | none | section |
