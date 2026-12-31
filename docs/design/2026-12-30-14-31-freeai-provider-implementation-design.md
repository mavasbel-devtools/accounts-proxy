# Implementation design: FreeAI provider

![2026-12-30-14-31-freeai-provider-implementation-design](2026-12-30-14-31-freeai-provider-implementation-design.drawio.svg)

## Change trigger

Request: integrate FreeAI.com for opencode and pi. Current revision: base commit recorded in the delivery plan header; no FreeAI package exists yet. Affected use cases: API-key login, catalog fetch and fallback, native OpenAI Chat Completions forwarding, model detail and client configuration exposure, and documentation/reference capture. Out of scope: translation to other formats, OAuth or device login, quota reporting, browser UI, changes to existing providers, published plans or remote operations.

## Before and after

| Entry condition | Current observable result | Required result | Preserved invariant | Evidence/scenario |
|---|---|---|---|---|
| Operator runs `login freeai` | Unknown provider login error | Hidden key prompt; valid key creates one `freeai` account; invalid/refused key exits 1 with no store write | Other gateway key logins still work; key never accepted as command argument or env | `S-FREEAI-LOGIN`, CLI contract |
| Client asks for models with `freeai` enabled and no key | Provider absent | Builtin FreeAI models are exposed as `ap-freeai`; no live upstream call without key | Existing gateway static list behavior unchanged | `S-FREEAI-CATALOG` |
| Client asks for models with key | Provider absent | `GET https://www.freeai.com/api/v1/models` with `Authorization: Bearer <key>` parsed; cache and refresh reuse existing gateway policy | Existing gateway lists and cache TTL unchanged | `S-FREEAI-CATALOG` |
| Client sends `openai-chat` request to a FreeAI model | Unknown model/provider | Body reaches `POST /chat/completions`; `model` is bare FreeAI id; vendor status, body, `x-request-id` and `retry-after` follow gateway rules | Existing provider request rewriting and streaming behavior unchanged | `S-FREEAI-CHAT` |
| Client sends Messages, Responses or Gemini to FreeAI | Unknown model/provider | 400 `unsupported_feature`; zero upstream calls | Strict translation: no silent format conversion | `S-FREEAI-CHAT` negative |
| Client asks opencode/pi configuration | FreeAI absent | Enabled FreeAI models appear under `ap-freeai` with correct base URL and API key placeholder/config | Existing provider entries byte-identical | `S-FREEAI-CONFIG` |

## Implementation boundary

Writable paths: new `packages/provider-freeai/**`; provider identity and reference map in `packages/core/src/domain/models.ts` and `packages/core/src/domain/model-details.ts`; composition wiring in `apps/proxy/src/composition/container.ts`; gateway e2e replay support in `tests/support/e2e/upstreams.ts` and `apps/proxy/tests/e2e/**`; docs under `docs/**`, `docs/reference/2026-12-30-14-31-freeai-*`, README/AGENTS/reference docs updated in place; package declarations in `package.json` / workspace manifests as required for `provider-freeai`; exact commands/tests listed in the plan. Untouched: existing provider packages, account ownership semantics, `GatewayProvider`/`GatewayModelList` behavior except any provider-agnostic bug proven by a failing test, existing captures, lock order, redaction manifest, and external live accounts/state.
Simplest algorithm: `FreeAiSpec` is a constant `GatewaySpec` with `apiBase`, `endpoints: { "openai-chat": { path: "/chat/completions" } }`, `requestIdHeader: "x-request-id"`; `parseModels` walks `data[]`, accepts rows with `object === "model"` and `free === true` and nonempty id, sets formats to `["openai-chat"]`, maps context/max tokens and known capabilities; `FreeAiCatalogSource` performs GET `/models` with optional Bearer key and throws on non-200/malformed root; `FreeAiKeyLogin` performs GET `/models` with key and returns `{ id: undefined, label: "FreeAI API key" }` on 200, throws `ProviderAuthRequiredError` on 401/403/other; composition uses `GatewayKeySession`, `GatewayModelList`, `GatewayCatalog`, `GatewayProvider` with builtin list. Existing components cannot already satisfy this because provider id, package domain/adapters, composition entry and builtin list are explicit per provider.
Compatibility: wire contract is additive; existing clients that do not enable `freeai` see unchanged output. Rollout order: capture reference and specs; add package abstractions and tests; wire composition; add e2e replay and client config coverage; update docs; run whole gate. Rollback: remove the new provider wiring and package, restore core provider list and reference map to base commit, leave existing providers and user accounts untouched; no data migration or destructive operation is required.

![2026-12-30-14-31-freeai-provider-implementation-design-sequence-use](2026-12-30-14-31-freeai-provider-implementation-design-sequence-use.drawio.svg)

![2026-12-30-14-31-freeai-provider-implementation-design-sequence-recover](2026-12-30-14-31-freeai-provider-implementation-design-sequence-recover.drawio.svg)

## UI stack decisions

None. This is a non-UI provider and CLI/docs change; no OpenPencil artifact, styling or UI state decision applies.

## Test allocation

Unit: `FreeAiSpec` constants, `parseModels` valid/invalid/row-filtering/capability/detail mapping, builtin list shape, key header/API base/paths, `FreeAiKeyLogin` status and identity behavior through a fake transport, `FreeAiCatalogSource` success/non-200/malformed root, core provider identity and reference map. Component: provider graph with fake transport/key session/state proving model list fallback, refresh, provider routing, format refusal, upstream request body/headers and response/error mapping. Live: repository has no live suite for gateways; live vendor proof is an operator action with a real key and is recorded as unverified until the user supplies one; existing gateway convention uses committed vendor specification and replay e2e. E2E: proxy daemon with replay upstream and `GATEWAYS` seam, CLI login and invalid key, model list with/without key, chat and stream positive/negative, unsupported formats, client config rendering for opencode and pi, docs in step.

## Regression gates

Unbound before plan approval. Planned commands: `bun run typecheck`, `bun run test:arch`, `bun run coverage`, `bun run test:e2e`, `bun run coverage:merged`, `bun run verify`, focused `bun test` paths for new unit/component/e2e files, `bun scripts/gate/mutation.ts --files ...` and `bun scripts/gate/granularity-report.ts`, `bun run lint:docs`; all from `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` or its worktree, expecting exit 0 and exact gate output. Baseline must be green before changes; after every step only touched gates re-run against baseline; final whole gate must be green.

## Negative requirements and handoff

Prove invalid input, missing/refused key, malformed vendor JSON, non-200 model list, unsupported format, upstream 400/401/403/413/429/502/503/504, SSE error after 200, timeout/cancellation through existing transport where applicable, disabled/unavailable client config, and hand-edited accounts file preservation. Evidence paths: `packages/provider-freeai/tests/unit`, `packages/provider-freeai/tests/component`, `apps/proxy/tests/e2e`, `docs/reference/2026-12-30-14-31-freeai-*`, plan review result. Unknowns: live FreeAI key response; verifier: user. Review verdict: recorded by the plan review round before approval.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-implementation-design.drawio | architecture | Architecture: changed FreeAI provider nodes | none | top |
| 2026-12-30-14-31-freeai-provider-implementation-design-sequence-use.drawio | sequence | Sequence: FreeAI chat after implementation | none | section |
| 2026-12-30-14-31-freeai-provider-implementation-design-sequence-recover.drawio | sequence | Sequence: FreeAI implementation failure path | none | section |
