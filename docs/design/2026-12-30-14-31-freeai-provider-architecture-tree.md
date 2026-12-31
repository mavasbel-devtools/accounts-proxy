# Architecture and dependency tree: FreeAI provider

![2026-12-30-14-31-freeai-provider-architecture-tree](2026-12-30-14-31-freeai-provider-architecture-tree.drawio.svg)

## Selection and system boundary

Runtime entry points: `apps/proxy/src/main/cli.ts` and `apps/proxy/tests/e2e` start the daemon; `buildGraph` in `apps/proxy/src/composition/container.ts` is the one composition root. External system: FreeAI API at `https://www.freeai.com/api/v1`, reached through `HttpTransportPort`. Excluded subsystems: no new process, queue, cache or store; existing `GatewayModelList`, `GatewayCatalog`, `GatewayKeySession`, `GatewayKeyLogin`, exchange logging and account locks are reused.

## Node allocation

| Exact node name | Parent | Kind | Responsibility | Absolute source path | Use case | Unit/E2E source scope |
|---|---|---|---|---|---|---|
| FreeAiSpec | provider-freeai | domain | Constants, paths, key check endpoint, model parser and built-in catalog | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-freeai/src/domain/freeai.ts` | `S-FREEAI-CATALOG`, `S-FREEAI-CHAT` | unit + e2e imported |
| FreeAiBuiltin | provider-freeai | domain | Committed fallback model list from the reference catalog | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-freeai/src/domain/builtin-models.ts` | `S-FREEAI-CATALOG` | unit + e2e imported |
| FreeAiCatalogSource | provider-freeai | adapter | Fetch and parse `GET /models`, throwing on non-200 or malformed root | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-freeai/src/adapters/outbound/freeai-adapters.ts` | `S-FREEAI-CATALOG` | unit + component + e2e imported |
| FreeAiKeyLogin | provider-freeai | adapter | Prompt text and vendor key check via `GET /models` | same file | `S-FREEAI-LOGIN` | unit + component + e2e CLI |
| GatewayProvider | provider-gateway | domain adapter | Shared native route, format check, upstream call and response mapping | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-gateway/src/adapters/outbound/gateway-provider.ts` | `S-FREEAI-CHAT` | preserved; e2e |
| GatewayModelList | provider-gateway | application adapter | Cache, refresh, fallback and logging for model lists | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-gateway/src/adapters/outbound/gateway-catalog.ts` | `S-FREEAI-CATALOG` | preserved; e2e |
| GatewayKeyLogin | provider-gateway | adapter base | Hidden prompt account creation and key-hash identity fallback | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-gateway/src/adapters/outbound/gateway-key-login.ts` | `S-FREEAI-LOGIN` | preserved; component |
| buildGateways | apps/proxy | composition root | Construct FreeAI spec, catalog source, session, list, key login and provider | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/src/composition/container.ts` | `S-FREEAI-LOGIN`, `S-FREEAI-CATALOG`, `S-FREEAI-CHAT` | unit + e2e |
| ProviderId | core | domain | Add `freeai` to provider union and display metadata | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/core/src/domain/models.ts` | all | unit + e2e |
| REFERENCE_PROVIDER | core | domain | Map FreeAI reference models to provider id when reference catalog has no row | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/core/src/domain/model-details.ts` | `S-FREEAI-CONFIG` | unit + e2e |
| OpencodeConfigCodec | dialect-opencode | inbound codec | Render enabled provider models using existing gateway convention | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/dialect-opencode/src/adapters/inbound/opencode-config.ts` | `S-FREEAI-CONFIG` | preserved; e2e |
| PiConfigCodec | dialect-pi | inbound codec | Render enabled provider models using existing gateway convention | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/dialect-pi/src/adapters/inbound/pi-config.ts` | `S-FREEAI-CONFIG` | preserved; e2e |

## Directory responsibility map

| Directory | Responsibility | Owning architecture node | Allowed dependents | Forbidden reverse dependency |
|---|---|---|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-freeai/src/domain` | Pure FreeAI spec, key check constants, model parser and builtin list | FreeAiSpec, FreeAiBuiltin | adapters, composition | No imports from adapters, apps/proxy or node/third-party modules |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-freeai/src/adapters/outbound` | Transport, catalog fetch and key login implementation | FreeAiCatalogSource, FreeAiKeyLogin | composition | No imports from apps/proxy or inbound codecs |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/src/composition` | Construct and wire provider graph | buildGateways | main | No domain logic copied here |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/core/src/domain` | Provider identity and shared model metadata | ProviderId, REFERENCE_PROVIDER | all workspaces | No provider-specific transport or HTTP imports |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/dialect-opencode/src`, `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/dialect-pi/src` | Client configuration rendering | OpencodeConfigCodec, PiConfigCodec | apps/proxy | Provider-specific branching for FreeAI unless existing gateway convention already handles it |

## Allowed dependency edges

`FreeAiSpec`, `FreeAiBuiltin` -> `provider-gateway/domain` and `core/domain`; `FreeAiCatalogSource` and `FreeAiKeyLogin` -> `provider-gateway/adapters/outbound` and ports plus `HttpTransportPort`; `buildGateways` -> provider adapters and shared gateway classes; `GatewayProvider` -> `HttpTransportPort`, `GatewayKeySessionPort`, `GatewayCatalogPort`; `core` -> no provider adapters. No core or domain module imports an adapter or external library. No new abstraction is introduced: the provider package supplies a `GatewaySpec` and two adapters to existing ports. No process, queue or cache is added; `GatewayModelList` already owns list caching and failure behavior.

![2026-12-30-14-31-freeai-provider-architecture-tree-context](2026-12-30-14-31-freeai-provider-architecture-tree-context.drawio.svg)

## Dependency and allocation gates

Unbound in this design. Planned bindings: `bun run test:arch` must exit 0; `bun run typecheck` must exit 0; `bun run coverage` must report 100% for unit/component/arch with every new file loaded; `bun run verify` must exit 0; `bun scripts/gate/mutation.ts --files <changed FreeAI files>` must report score 100%; the diagram box check for every file in the Diagrams table must print `ok`. Definition paths to bind in the plan: `scripts/gate/verify.ts` and `tests/arch/architecture.test.ts`.

## Decision evidence

Inspected: `packages/provider-gateway/src/domain/gateway.ts`, `packages/provider-gateway/src/adapters/outbound/gateway-key-login.ts`, `packages/provider-cheaper-inference/src/domain/cheaper-inference.ts`, `packages/provider-cheaper-inference/src/adapters/outbound/cheaper-inference-adapters.ts`, `apps/proxy/src/composition/container.ts`. Alternatives rejected: adding a translation layer (no vendor endpoint or spec evidence), generic configuration gateway (no use case), new port (existing `GatewayCatalogSourcePort`, `GatewayKeyLogin`, `GatewayProvider` and `GatewayModelList` suffice). Unknown: live key availability; verifier is the user.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-architecture-tree.drawio | architecture | Architecture: FreeAI provider boundaries | none | top |
| 2026-12-30-14-31-freeai-provider-architecture-tree-context.drawio | context | Context: FreeAI provider external boundaries | none | section |
