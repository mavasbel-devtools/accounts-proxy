# Architecture and dependency tree — AP · relay-agy

![2026-12-13-19-51-relay-agy-architecture](2026-12-13-19-51-relay-agy-architecture.drawio.svg)

Assigns each product behavior to a module and proves dependency direction before implementation. Behavior
definitions live in `2026-12-13-19-51-relay-agy-product.md` and are referenced here, not repeated.

## Selection and system boundary

Code work adding responsibilities (ported builders, translators), dependencies (new workspace, core id
registration), and composition (new provider branch). Runtime entry points: the daemon's existing HTTP routes
(unchanged) and CLI (one new provider section, existing `login`/config machinery unchanged). External systems:
`daily-cloudcode-pa.googleapis.com` (already called by `AP · Antigravity`; same host, ported request
construction) and `models.opencode.ai` (reference enrichment, unchanged). Existing module evidence: the anatomy
probe (registration `models.ts`, display `client-connection.ts`, composition `container.ts:464-486`, routing
`passthrough-service.ts`, errors `errors.ts`). Excluded subsystems: `provider-gateway` (subscription provider,
never used), `apps/pi-extension` runtime (config entries only), `scripts/recon` (unchanged), the live-teardown
harness (evidence stays in scratch, never ships).

## Node allocation

Planned node names are specified here and are used unchanged in code; the builder proves the match.

| Exact node name | Parent | Kind | Responsibility | Absolute source path | Use case | Unit/E2E source scope |
|---|---|---|---|---|---|---|
| `provider-relay-agy` | repo root | workspace | Owns the relay-agy provider: domain, ports/outbound, adapters/outbound | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-relay-agy/` (new) | All product leaves | All new files |
| `relay-envelope.ts` | provider-relay-agy domain | domain | Ported `GenerateContent`/`streamGenerateContent` request builder; catalog-exact `thinkingBudget` | `.../provider-relay-agy/src/domain/relay-envelope.ts` (new) | Chat leaves | Same file |
| `relay-trajectory.ts` | provider-relay-agy domain | domain | Ported trajectory labels, requestId shape, step counter | `.../provider-relay-agy/src/domain/relay-trajectory.ts` (new) | Chat leaves | Same file |
| `relay-models.ts` | provider-relay-agy domain | domain | Ported `fetchAvailableModels` mapping to descriptors + limits | `.../provider-relay-agy/src/domain/relay-models.ts` (new) | Picker leaves | Same file |
| `relay-translate.ts` | provider-relay-agy domain | domain | Messages/Chat/Responses translators into and out of the envelope, strict refusal set | `.../provider-relay-agy/src/domain/relay-translate.ts` (new) | Translated chat leaves | Same file |
| `namespace-alias.ts` | provider-antigravity domain | domain (reused) | The `tools.opencode.`↔`tools.agy.` table; single source of truth, declared dependency, no copy | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-antigravity/src/domain/namespace-alias.ts` | Alias rewrite in every turn | Existing file, existing tests |
| `RelayAgyProvider` | provider-relay-agy adapters/outbound | adapter | `extends ProviderPort`, `id="relay-agy"`, serves all four formats, 400/503 mapping | `.../provider-relay-agy/src/adapters/outbound/relay-agy-provider.ts` (new) | All leaves | Same file |
| `RelayAgyModelList` | provider-relay-agy adapters/outbound | adapter | `extends ModelListCacheBase`, `cacheKey="relay-agy/model-catalog"`, ported live fetch | `.../provider-relay-agy/src/adapters/outbound/relay-agy-catalog.ts` (new) | Picker leaves | Same file |
| `AntigravitySession` | provider-antigravity adapters/outbound | adapter (reused) | The single Google OAuth session/renewer; relay-agy shares the account, no second renewer | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-antigravity/src/adapters/outbound/antigravity-session.ts` (verify exact name at step 1) | Signed-in turns | Existing file, existing tests |
| `ProviderId relay-agy` | core domain | core | New union member + subscription-list entry + display name `relay-agy` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/core/src/domain/models.ts`, `.../client-connection.ts` | Menu name, config key | Core files (covered) |
| `buildGraph relay-agy branch` | apps/proxy composition | composition root | The only place adapters are constructed; wires session→list→catalog→runner→provider | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/src/composition/container.ts` | Wiring all leaves | Composition (covered) |
| `OpencodeConfigCodec relay-agy` | dialect-opencode adapters/inbound | adapter | `ap-relay-agy` entry with reasoning variants + multi-format compatibility overrides | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/dialect-opencode/src/adapters/inbound/opencode-config-codec.ts` | Opencode picker | Codec file (covered) |
| `PiConfigCodec relay-agy` | dialect-pi adapters/inbound | adapter | `ap-relay-agy` per-model api/baseUrl entries | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/dialect-pi/src/adapters/inbound/pi-config-codec.ts` | Pi picker | Codec file (covered) |

## Allowed dependency edges

| Source node | Target node | Direction | Reason | Forbidden reverse |
|---|---|---|---|---|
| `relay-translate.ts` | `relay-envelope.ts` | compile | Translators target the one envelope builder | Envelope never imports translators |
| provider-relay-agy domain | provider-antigravity domain (`namespace-alias.ts`) | compile | One alias table; declared workspace dep | No antigravity→relay-agy edge |
| `RelayAgyProvider` | relay ports + `ProviderPort` | compile/runtime | Adapter implements its ports; constructor takes abstractions | Ports never name the adapter |
| `RelayAgyModelList` | `AntigravitySession`, `ModelListCacheBase` | runtime | Shared account reads; standard keep-rules | Session never names the list |
| `buildGraph` branch | all new adapters | runtime | Sole wiring point (composition owns everything) | Adapters never self-construct |
| Codecs | `DescribeModelsService` output | runtime | Entries derive from the detailed catalog | Catalog never names codecs |

Abstractions exist only at the listed ports. No process, queue, cache beyond `ModelListCacheBase`, or store
beyond the shared accounts file is added; the model list's failure modes (stale serve, background refetch, kept
list on fetch failure) are inherited unchanged. No new persistence, no new credential handling.

## Required diagrams

Architecture main (core, ports, new + reused adapters, external systems, composition root, directed edges,
embedded top) plus context (unchanged trust boundary, embedded below). The fault-affected refusal paths
(unsigned account; untranslatable field) are covered by the `alt` frame of the hosted envelope sequence (see
Diagrams table); the 429 path by the hosted resilience sequence.

![2026-12-13-19-51-relay-agy-architecture](2026-12-13-19-51-relay-agy-architecture.drawio.svg)

![2026-12-13-19-51-relay-agy-architecture-context](2026-12-13-19-51-relay-agy-architecture-context.drawio.svg)

Gates (2026-12-14): box-check `ok` on both (10/6 boxes, all edges labeled); freshness content-count 1 on both;
main-session PNG inspection of the envelope sequence and sibling batches confirmed clean routing (the only
crossing anywhere is a sequence-message-over-lifeline stem in the 429 diagram, which the notation permits).

## Dependency and allocation gates

Bind before approval: the repo architecture gate (`tests/arch/architecture.test.ts`, exact command bound at plan
step 1): exit 0, zero forbidden edges; scenario granularity generator: exit 0, zero unassigned modules/use cases,
unloaded files counted 0%. Diagram gates per 8.4 when diagrams exist.

## Negative requirements

No core import from adapters; no adapter hierarchy beyond the port; no test-only abstraction; no speculative
extension point; no module without the product row above. Denied entry, malformed dependency response,
cancellation, timeout, and failed wiring are tested through the assigned ports (negatives record).

## Decision evidence

- Reuse over copy for the alias table and the OAuth session: one renewer, one table, no drift between two
  truths. Rejected alternative (fully independent session + copied table): doubles renewal traffic and lock
  contention for zero capability gain.
- New (not shared) model-list cache: the ported fetch has its own keep semantics and key; sharing the antigravity
  list would couple two providers' refresh cycles.
- All-four-formats `nativeFormats`: this provider translates, so every served format is native to it; the 400
  rule still fires per field, not per format.
- Unknowns with owners: exact `WireFormat` literal spellings (owner: builder, source `route-handler.ts`,
  bound step 1); exact session class/file name (owner: builder, bound step 1); opencode compatibility override
  contents (owner: planner, fixed in the interface record before builder handoff).
- Review: Plannotator decision pending (round 1 opens after diagrams).

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `2026-12-13-19-51-relay-agy-architecture.drawio(.svg)` | architecture | Architecture: AP · relay-agy | none | top |
| `2026-12-13-19-51-relay-agy-architecture-context.drawio(.svg)` | context | Context: relay-agy trust boundary | architecture | diagrams section |
| host: `2026-12-13-19-51-relay-agy-interface.md` | sequence | Sequence: ported envelope delivery | interface | interface top |
