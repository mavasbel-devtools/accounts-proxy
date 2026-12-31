# API conformance cases: FreeAI provider

![2026-12-30-14-31-freeai-provider-api-conformance-cases](2026-12-30-14-31-freeai-provider-api-conformance-cases.drawio.svg)

## Selection trigger

Contract authority: the committed FreeAI capture (`docs/reference/2026-12-30-14-31-freeai-api.md` and raw `...openapi.json`, version 1.0.0) for upstream; existing proxy API reference/schema (`docs/reference/2026-10-17-19-26-proxy-api.md`, `...proxy-openapi.json`) for the local daemon surface. Operation identifiers: FreeAI upstream `GET /models`, `POST /chat/completions`; proxy model listing via existing routes and gateway chat route. Base URL upstream `https://www.freeai.com/api/v1` (test seam rewrites origin only, path kept). Auth: `Authorization: Bearer <key>` on both upstream calls.

## Wire examples and conformance matrix

```text
Request upstream: GET /api/v1/models
Authorization: Bearer <key>
Expected response: 200 application/json
Body: {"object":"list","data":[{"id":"auto/coding:free","object":"model","created":...,"owned_by":"...","name":"...","description":"...","free":true,"context_length":...,"max_output_tokens":...,"capabilities":{"tool_calling":true}}]}
```

```text
Request upstream: POST /api/v1/chat/completions
Authorization: Bearer <key>
Content-Type: application/json
Body: {"model":"auto/coding:free","messages":[{"role":"user","content":"ping"}],"stream":false}
Expected response: 200 application/json
Body: {"id":"...","object":"chat.completion","created":...,"model":"auto/coding:free","choices":[{"index":0,"message":{"role":"assistant","content":"pong"},"finish_reason":"stop"}],"usage":{...}}
Header: x-request-id when present
```

| Variation | Contract result | Persistence/state oracle |
|---|---|---|
| Valid native chat JSON | exact upstream request path/method/auth/content-type/model; client receives 200 and body/header | upstream call count 1; no account rotation |
| Native stream | upstream and client preserve `text/event-stream`; exact event order; later error event preserved | upstream call count 1; no synthetic retry |
| Unsupported client format | proxy 400 `unsupported_feature`; upstream calls 0 | accounts unchanged |
| Missing/invalid FreeAI key | proxy documented auth error; upstream calls 0 or vendor 401 passed per key rules; no other account selected | no key written/logged |
| Upstream 401/403 | pass status/body as gateway rule; no rotation | no alternate account/provider calls |
| Upstream 400/413/502/503/504 | pass status/body per gateway rule; no translation | one upstream call |
| Upstream 429 with Retry-After: 7 | pass 429 and retry-after 7 | one upstream call; client sees retry-after |
| Malformed /models JSON | refresh fails; kept previous valid list/builtin responds | upstream call 1 refresh; client list remains valid |
| GET /models 401/500 | refresh fails; kept list; logged failure | no account write |
| Duplicate/unknown model rows | parser skips invalid rows; valid ids only; no invented fields | expected model count |
| Missing method/modified model | 405/404 or upstream error per existing gateway route; no unintended writes | zero unintended side effects |

Method and pagination: FreeAI API has no pagination parameter; `/models` returns complete data list. Record pagination as inapplicable for this contract. Unsupported method on `/models` is tested only at replay boundary; proxy only issues GET.

![2026-12-30-14-31-freeai-provider-api-conformance-cases](2026-12-30-14-31-freeai-provider-api-conformance-cases.drawio.svg)

## Required data, fixtures and oracles

Synthetic key, literal JSON fixtures copied from public capture without live account data, fixed expected model details and status/header mappings. Oracle: committed FreeAI OpenAPI and llms capture plus existing proxy contract. Assert exact upstream method/url/header/body, client status/headers/body, call counts, redaction and state files. Negative control: mutate expected model id or retry-after in fixture and confirm test fails.

## Isolation and cleanup

Each test uses a run-specific temp home and replay namespace; no real endpoint called; stop all workers; delete owned temp files; assert zero replay requests remaining outside expected counts and zero accounts written during negative cases.

## Project-command bindings and binary gates

Unbound until implementation. Bind focused component tests and proxy e2e replay tests, plus `bun run verify`; expected exit 0, zero undocumented status/header/schema deviations, exact side-effect counts, redaction checks pass, cleanup count zero. Map tags to component/live/e2e tests; live operator path remains separate and needs user key.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-api-conformance-cases.drawio | sequence | Sequence: FreeAI chat contract path | none | top |
