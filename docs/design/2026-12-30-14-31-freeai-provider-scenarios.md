# Scenario specification: FreeAI provider

![2026-12-30-14-31-freeai-provider-scenarios](2026-12-30-14-31-freeai-provider-scenarios.drawio.svg)

## Feature narrative and rules

As an operator or agent client, use FreeAI through accounts-proxy for native OpenAI Chat Completions, with a key read only at the hidden prompt and with unsupported formats refused rather than translated.

| Rule | Observable promise | Source to bind |
|---|---|---|
| Key login is hidden and checked | `login freeai` prompts without echo, checks the key with `GET /models`, stores one `freeai` account only on success | `docs/reference/2026-12-30-14-31-freeai-api.md`; existing CLI contract |
| Catalog is honest | With a key, live `/models` data is used; without a key, builtin catalog is used; non-200/malformed keeps the previous valid list or builtin and reports a refresh failure | FreeAI OpenAPI, `/models`; existing `GatewayModelList` rules |
| Native chat only | Only `openai-chat` is native; request body reaches `/chat/completions` with the bare model id; other formats answer 400 `unsupported_feature` with no upstream call | `GatewaySpec.endpoints`; FreeAI OpenAPI |
| Failures are visible | Vendor 401, 403, 413, 429 (with `Retry-After` when present), 502, 503, 504 and stream error events are surfaced; no account rotation or silent retry | FreeAI OpenAPI and `llms-full.txt`; existing gateway rules G1-G4 |
| Client configs expose the provider | opencode `GET /opencode/config.json` and pi `GET /pi/models.json` include `ap-freeai` and its models when enabled and available; disabled/unavailable omits it | existing model catalog rules |
| Secrets stay private | API key never appears in logs, error messages, committed captures, docs, or command arguments | existing trust rules; `scripts/recon/shared/redaction.json` |

## Acceptance examples

```gherkin
Feature: FreeAI provider

  Scenario S-FREEAI-LOGIN-POS: Store a valid FreeAI key
    Given the operator has a valid FreeAI API key
    When the operator runs login freeai at a hidden prompt
    Then GET https://www.freeai.com/api/v1/models receives Authorization: Bearer <key>
    And one freeai account is stored under the accounts file lock
    And the command exits 0

  Scenario S-FREEAI-LOGIN-NEG-MISSING: No key entered
    Given the hidden prompt receives an empty value
    When login freeai runs
    Then the command exits 1 with an error naming the missing key
    And the accounts file is unchanged

  Scenario S-FREEAI-LOGIN-NEG-REFUSED: Vendor refuses the key
    Given GET /models returns 401 or 403
    When login freeai runs
    Then the command exits 1 with a redacted authentication error
    And no freeai account is written

  Scenario S-FREEAI-CATALOG-STATIC: No key means builtin catalog
    Given freeai is enabled and has no stored key
    When a client reads the model list
    Then the configured FreeAI builtin models are returned
    And no GET /models request is made

  Scenario S-FREEAI-CATALOG-LIVE: Valid key lists vendor models
    Given a stored freeai key and a replay answer with three free models
    When the proxy refreshes the list
    Then the client sees those three ids in response order
    And each model accepts only openai-chat
    And the request carried Bearer auth and accept: application/json

  Scenario S-FREEAI-CATALOG-NEG-MALFORMED: Malformed list keeps fallback
    Given a stored key and a malformed /models body
    When the proxy refreshes the list
    Then the previous valid or builtin list is kept
    And the refresh logs a failure
    And the client request still succeeds

  Scenario S-FREEAI-CHAT-USE: Native chat completes
    Given a stored key and model auto/coding:free
    When a client sends a native OpenAI Chat Completions request with stream false
    Then the proxy posts /chat/completions with model auto/coding:free and the original messages
    And returns the vendor status and JSON body with x-request-id when present

  Scenario S-FREEAI-CHAT-NEG-FORMAT: Unsupported format is refused
    Given a FreeAI model
    When a client sends an Anthropic Messages or OpenAI Responses or Gemini request
    Then the proxy returns HTTP 400 with code unsupported_feature
    And zero FreeAI upstream calls are made

  Scenario S-FREEAI-CHAT-NEG-UPSTREAM: Vendor failure is passed through
    Given the FreeAI replay answers 429 with Retry-After: 7
    When a native chat request is sent
    Then the client receives 429 and retry-after: 7
    And no alternate account or provider is tried

  Scenario S-FREEAI-CHAT-STREAM-ERROR: Stream error after HTTP 200 is preserved
    Given FreeAI answers HTTP 200 text/event-stream with a later error data event
    When the native stream is forwarded
    Then the client receives the same status, media type and event sequence
    And the proxy does not convert the stream

  Scenario S-FREEAI-CONFIG-OPENCODE-PI: Clients list the provider
    Given freeai is enabled and its catalog is loaded
    When opencode and pi request their generated configs
    Then ap-freeai is present with the base URL http://127.0.0.1:<port>/freeai/v1 or the configured gateway base convention
    And every FreeAI model uses the openai-chat API
    And disabled or unavailable freeai is omitted
```

![2026-12-30-14-31-freeai-provider-scenarios](2026-12-30-14-31-freeai-provider-scenarios.drawio.svg)

![2026-12-30-14-31-freeai-provider-scenarios-sequence-recover](2026-12-30-14-31-freeai-provider-scenarios-sequence-recover.drawio.svg)

## Required data, fixtures and oracles

Synthetic data: a fixed fake API key `freeai-test-key`, replay JSON model lists with known ids, context lengths, max output tokens and capability flags, fixed timestamps, replay SSE streams including a mid-stream error and an empty final answer, and accounts files in an isolated temp home. Oracles are the committed FreeAI OpenAPI/text capture, explicit expected JSON objects written independently of `parseModels`, GatewaySpec headers and paths, and exact HTTP status/header/body expectations. Never derive expected model details using the production parser. Negative controls: remove a required `freeai` route or change a status expectation to prove tests fail.

## Isolation and cleanup

Each test uses a unique temp home and accounts file; keys are synthetic only. E2E starts the real proxy with the `GATEWAYS` seam pointing at the replay origin and ends through the normal signal exit path; teardown removes only owned temp directories and asserts no daemon remains. No live FreeAI account is touched; no capture contains a real key.

## Project-command bindings and binary gates

Unbound until the plan replaces them with executable commands. Planned: unit/component tests from the worktree run directory; proxy e2e focused and full gates; diagram gate. Pass requires every named scenario and negative to execute once in each required tier, zero skipped scenarios, exit 0 from each runner, and cleanup count zero. Granularity report must show zero missing/duplicate/orphan scenario tag.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-scenarios.drawio | sequence | Sequence: FreeAI successful native chat | none | top |
| 2026-12-30-14-31-freeai-provider-scenarios-sequence-recover.drawio | sequence | Sequence: FreeAI scenario recovery paths | none | section |
