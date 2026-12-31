# Decision record: FreeAI provider

![2026-12-30-14-31-freeai-provider-decision-record](2026-12-30-14-31-freeai-provider-decision-record.drawio.svg)

## Decision identity

Status proposed; accepted when the delivery plan is approved. Decider: repository owner (user). Affected boundaries: provider catalog, API-key login, model list, OpenAI Chat Completions forwarding, opencode and pi configuration. No earlier decision is superseded; this adds a new gateway beside openrouter, opencode, opencode-go and cheaper-inference.

## Forcing context and ranked drivers

Current evidence: `packages/provider-gateway/src/domain/gateway.ts` provides the shared gateway spec, request rewriting, response header forwarding, model list cache and key session contracts. The composition root in `apps/proxy/src/composition/container.ts` constructs each gateway explicitly; there is no configuration-only way to add a gateway. The FreeAI OpenAPI at `https://www.freeai.com/openapi.json` (title FreeAI API, OpenAPI 3.1.0, version 1.0.0) declares server `https://www.freeai.com/api/v1`, `GET /models`, `POST /chat/completions`, and Bearer authentication. The `llms-full.txt` text at `https://www.freeai.com/llms-full.txt` names `auto/coding:free` as the default model and documents `x-request-id` and `Retry-After`.
Ranked drivers: correctness against the vendor's published wire contract; no secret exposure; preservation of existing gateway behavior; strict format honesty; maintainability with one provider package and shared gateway code.

## Alternatives considered

| Option including no change | Drivers satisfied | Evidence | Cost/risk | Reason chosen or rejected |
|---|---|---|---|---|
| No change | Existing gateways unchanged | Current provider inventory | FreeAI unavailable | Rejected: the request is to support FreeAI for opencode and pi |
| Configuration-only generic gateway | No new package | `container.ts` wires each gateway in code | Requires inventing a plugin/config surface and a second gateway engine | Rejected: speculative abstraction with no existing use case and more risk |
| New provider package over `provider-gateway` | Reuses shared auth, transport, cache, request and response contracts | Existing `provider-cheaper-inference` and `provider-openrouter` packages | New package, provider id, tests and docs | Chosen: smallest change that matches existing architecture |
| Translate FreeAI Chat Completions into Responses or Messages | Could expose more formats | FreeAI OpenAPI declares only `/models` and `/chat/completions` | Would invent translation semantics and violate strict-translation evidence law | Rejected: only `openai-chat` is native; other formats return 400 `unsupported_feature` |

## Adopted rule and consequences

Rule: `freeai` is an API-key gateway provider with base URL `https://www.freeai.com/api/v1`, endpoints `GET /models` and `POST /chat/completions`, Bearer key header, native format `openai-chat` only, response request id header `x-request-id`, and `Retry-After` forwarded on 429. The key is read only at the hidden CLI prompt, checked by `GET /models` with the key, and stored through the existing accounts store and locks. The model list is the live `/models` answer when a key exists and a committed built-in catalog otherwise. The proxy forwards native chat bodies with only the model replaced, forwards upstream status and headers where the shared gateway contract says so, performs no account rotation, and exposes no other format. opencode and pi configurations include `freeai` when enabled and the catalog is not unavailable.
Consequences: positive: one more provider uses the existing gateway contracts and both client codecs stay provider-agnostic. Negative: FreeAI users get only the Chat Completions dialect through the proxy; unsupported formats are refused by design. Neutral: existing gateways and account ownership remain unchanged.
Reopen the decision if FreeAI documents another endpoint or if a second native transport is required for a user capability.

![2026-12-30-14-31-freeai-provider-decision-record](2026-12-30-14-31-freeai-provider-decision-record.drawio.svg)

## Confirmation gate

Unbound before implementation. The delivery plan binds `bun run typecheck`, `bun run test:arch`, `bun run coverage`, `bun run test:e2e`, `bun run verify`, the FreeAI focused tests, and the docs lint command with absolute working directory, expected output and evidence path. A violating case must prove `POST /messages` or another non-chat format to a FreeAI model answers 400 `unsupported_feature` without an upstream call.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-decision-record.drawio | context | Context: FreeAI provider decision | none | top |
