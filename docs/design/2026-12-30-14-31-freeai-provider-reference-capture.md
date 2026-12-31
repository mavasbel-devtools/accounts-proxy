# Verifiable reference capture: FreeAI API

![2026-12-30-14-31-freeai-provider-reference-capture](2026-12-30-14-31-freeai-provider-reference-capture.drawio.svg)

## Capture trigger and identity

Originating question: what endpoints, authentication, model fields, headers and error behavior does FreeAI document for proxy integration? Consumer documents: this design set and the future `docs/reference/2026-12-30-14-31-freeai-api.md`. Source URLs: `https://www.freeai.com/openapi.json` and `https://www.freeai.com/llms-full.txt`; publisher/owner: FreeAI.com; retrieval date: 2026-12-30, local timezone; access method: HTTPS GET; relevant version: OpenAPI title `FreeAI API`, OpenAPI `3.1.0`, info version `1.0.0`; text capture is the site's full llms text as served on that date. No live account or authenticated response is captured. Planned raw capture paths (Step 2 of the plan): `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-openapi.json` and `...-freeai-llms-full.txt`, each with a separate `.sha256` sidecar and a derived `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-api.md` claim extract. The raw bytes must be saved exactly and hashed after retrieval; this design does not claim those paths exist until the plan step runs.

## Captured material and checksum

Planned binding: raw capture absolute paths as above; media type `application/json` for OpenAPI and `text/plain; charset=utf-8` for llms text; expected retrieval status 200; SHA-256 computed by `shasum -a 256 <absolute raw path> > <absolute path>.sha256`; derivative Markdown has its own checksum sidecar if treated as a capture. Never store a file's digest inside the file. Record redirects/truncation if any; if retrieval fails or returns another version, stop and report rather than copying from memory. Current design facts below come from the retrieved OpenAPI/text used in this planning session; the plan step must regenerate and verify captures before implementation uses them.

## Claim extraction

| Claim used | Exact excerpt or measurement | Source location | Version/applicability | Consumer section |
|---|---|---|---|---|
| Base URL | `servers: [{url: "https://www.freeai.com/api/v1"}]` | OpenAPI servers | FreeAI API 1.0.0 | decision, implementation, scenarios |
| Endpoints | paths `/models` GET and `/chat/completions` POST | OpenAPI paths | same | spec, implementation |
| Auth | `bearerAuth: {type: http, scheme: bearer}` | OpenAPI securitySchemes | same | login, security |
| Key creation URL | description `Create a FreeAI API token at https://www.freeai.com/settings/api` | OpenAPI securitySchemes.bearerAuth | same | CLI contract, README |
| Model list fields | ModelList data items required id, object, created, owned_by, name, description, free; optional context_length, max_output_tokens, capabilities | OpenAPI components.schemas.ModelList | same | parser, catalog scenarios |
| Chat request rules | model default `auto/coding:free`; only one of max_tokens/max_completion_tokens; stream default false; tool, image, structured support varies | OpenAPI ChatRequest; llms-full lines 37-110 | same | forwarding rules, docs |
| Error statuses | 400/401/403/413/429/502/503/504 with `Retry-After` on 429 | OpenAPI /chat/completions responses | same | forwarding/error scenarios |
| Request id | text: save `x-request-id` response header when available; stream error has `error.request_id` | llms-full lines 375, 420 | same | spec requestIdHeader, docs |
| Free request limits | `FreeAI has no per-minute or daily request limits` | llms-full lines 478, 408 | same | operator docs; no proxy quota feature |
| Default model | `auto/coding:free` | llms-full lines 6, 254, 584 | same | builtin catalog |

![2026-12-30-14-31-freeai-provider-reference-capture](2026-12-30-14-31-freeai-provider-reference-capture.drawio.svg)

## Freshness and replacement

Source owner: FreeAI.com. Refresh trigger: vendor changes API version, endpoint list, auth, model schema, error statuses or headers; also before any live model-list claim. Expiry condition: a new capture with a later timestamp supersedes claims; old captures remain as historical files and are never overwritten. Affected claims if changed: endpoint paths, model parser fields, requestIdHeader, Retry-After handling, default model and README instructions. No secrets or personal identifiers are present in the two public documents; if a future capture includes any, redact before committing and record the redaction without private values.

## Integrity gates

Unbound until Step 2 writes the files. Bind exact absolute paths and exact commands: `shasum -a 256 -c /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-openapi.json.sha256` and same for llms text, expecting exit 0 and `...: OK`; `bun run lint:docs` expecting exit 0; the diagram box check for this document expecting `ok` for each file. Negative control in scratch: copy a capture and its sidecar into scratch, verify copy passes, alter only the copy, verify `shasum -a 256 -c` fails nonzero, then keep authoritative files untouched. If retrieval is blocked or version differs, this document remains unverified and blocks claiming capture success.

## Negative requirements

Reject changed bytes, missing sidecar, malformed sidecar, truncated retrieval, wrong version, unsuperseded replacement, unsupported excerpt interpretation, or claims sourced from memory rather than capture. Preserve retrieval evidence, command outputs and any unresolved verifier.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-reference-capture.drawio | flowchart | Flowchart: FreeAI reference capture integrity | none | top |
