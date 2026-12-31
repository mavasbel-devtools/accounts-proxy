# Product capability tree: FreeAI provider

![2026-12-30-14-31-freeai-provider-product-tree](2026-12-30-14-31-freeai-provider-product-tree.drawio.svg)

## Selection and boundaries

Request: add FreeAI (`https://www.freeai.com/api/v1`) as a supported provider in accounts-proxy for opencode and pi. Actors: the operator who enters the key and enables the provider; the proxy; an opencode or pi client sending a model request. Current behavior: overloaded context in `packages/provider-gateway/src/domain/gateway.ts`; provider identity in `packages/core/src/domain/models.ts`; wiring in `apps/proxy/src/composition/container.ts`; client rendering in `packages/dialect-opencode` and `packages/dialect-pi`.
Excluded capabilities: format translation to/from Responses, Messages or Gemini; fallback account rotation; account management or quota reporting endpoints; browser or device login; storing prompts outside existing exchange logs; syncing FreeAI models from any source other than `GET /models` or the committed built-in list.

## Capability ownership

| Capability name | Parent capability | Actor and goal | Observable success | Failure and recovery | Scenario source |
|---|---|---|---|---|---|
| FreeAI provider capabilities | root | Operator and client use FreeAI through the proxy | FreeAI is listed, configured and callable | Unsupported access or vendor failure is reported without silent fallback | this document; `docs/design/2026-12-30-14-31-freeai-provider-scenarios.md` |
| Sign in with a FreeAI API key | FreeAI provider capabilities | Operator stores a usable key | `login freeai` stores one account and exits 0 | Missing, invalid or refused key reports an error and stores nothing | `S-FREEAI-LOGIN` |
| List FreeAI models and limits | FreeAI provider capabilities | Client discovers usable model ids | With key, live `/models` is cached; without key, builtin models remain | Live failure keeps a previously valid list or builtin list | `S-FREEAI-CATALOG` |
| Forward an OpenAI chat turn | FreeAI provider capabilities | Client gets an answer through native `openai-chat` | Request reaches `/chat/completions` with selected model and returns vendor status/body; stream stays a stream | Missing key, unsupported format, upstream 401/429/other error is surfaced cleanly | `S-FREEAI-CHAT` |
| Expose opencode and pi configurations | FreeAI provider capabilities | Agent client displays and selects `ap-freeai` models | Both config documents include enabled FreeAI models with the correct base URL and API | Disabled or unavailable provider is omitted; config still parses | `S-FREEAI-CONFIG` |
| Refuse unsupported formats or missing access | FreeAI provider capabilities | Caller learns the exact limitation | 400 `unsupported_feature` or 401 auth-required with no upstream call | Operator fixes format selection or completes login | `S-FREEAI-CHAT`, `S-FREEAI-LOGIN` |

## Acceptance boundary

Entry condition: the operator has enabled `freeai` in `proxy.yaml` and, for live calls, completed `login freeai` with a FreeAI API key. Terminal result: a native OpenAI Chat Completions request through the proxy reaches FreeAI and returns the vendor answer or the proxy's documented refusal; opencode and pi configurations expose the provider's models. Changed behavior: new provider id, key login, catalog, request route, client listing and documentation. Preserved behavior: all existing provider ids, account ownership aliases, formats, cache policy, lock order, redaction and strict-translation rules remain unchanged.

## Required data and negative paths

Unknowns and verifiers: no live FreeAI key is present in the repository; a live vendor round-trip can be performed only by the user with a key. The repository proof uses the committed FreeAI OpenAPI and text capture plus hermetic replay. Negative paths are invalid/refused key, missing key, malformed/unsupported format, malformed model list JSON, live list HTTP error, upstream 400, 401, 403, 413, 429 with and without `Retry-After`, 502/503/504, SSE error after HTTP 200, and client config generation with provider disabled or unavailable.

![2026-12-30-14-31-freeai-provider-product-tree-sequence-use](2026-12-30-14-31-freeai-provider-product-tree-sequence-use.drawio.svg)

![2026-12-30-14-31-freeai-provider-product-tree-sequence-recover](2026-12-30-14-31-freeai-provider-product-tree-sequence-recover.drawio.svg)

## Binary validation gates

Unbound in this design until plan approval. Planned bindings: FreeAI unit/component tests, proxy e2e replay tests, `bun run typecheck`, `bun run test:arch`, `bun run coverage`, `bun run test:e2e`, `bun run coverage:merged`, `bun run verify`, and the diagram box check for all files in this document. Every leaf must map to at least one positive and negative scenario; missing mapping fails the granularity report.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-product-tree.drawio | product tree | Product tree: FreeAI provider capabilities | none | top |
| 2026-12-30-14-31-freeai-provider-product-tree-sequence-use.drawio | sequence | Sequence: use FreeAI chat | none | section |
| 2026-12-30-14-31-freeai-provider-product-tree-sequence-recover.drawio | sequence | Sequence: reject or recover FreeAI failure | none | section |
