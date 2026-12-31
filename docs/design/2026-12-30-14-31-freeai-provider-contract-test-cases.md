# Contract test cases: FreeAI consumer and provider compatibility

![2026-12-30-14-31-freeai-provider-contract-test-cases](2026-12-30-14-31-freeai-provider-contract-test-cases.drawio.svg)

## Contract scope and bindings

Provider: proxy FreeAI provider (`GatewayProvider`, `FreeAiCatalogSource`, `FreeAiKeyLogin`) against upstream FreeAI HTTP contract. Consumers: proxy inbound OpenAI Chat Completions route, `OpencodeConfigCodec`, `PiConfigCodec`, `login freeai` CLI, and docs. Supported versions: FreeAI OpenAPI 1.0.0 as captured on 2026-12-30; proxy repository base commit plus additive change. Authentication/error contract: Bearer key for upstream; existing proxy token guard for local routes; upstream statuses 400/401/403/413/429/502/503/504 and `x-request-id`/`retry-after` forwarding; strict unsupported-format 400. No old-version consumer break is allowed; existing providers and client config schema versions remain unchanged.

![2026-12-30-14-31-freeai-provider-contract-test-cases](2026-12-30-14-31-freeai-provider-contract-test-cases.drawio.svg)

## Version cutover agreement

This is additive, so no migration window or consumer action is required. New producer = proxy with `freeai` enabled; old supported consumers (clients that do not request FreeAI models) receive byte-identical behavior; migrated consumers select `ap-freeai` and native Chat Completions. Unsupported combinations: non-chat format to FreeAI is explicitly rejected; unknown model id follows existing catalog unknown-model behavior after refresh; missing key login is rejected. Retirement owner: maintainer/user; removal is out of scope for this plan.

## Boundary conformance cases

| Binding/version | Input or stimulus | Expected response/exit/event | Expected persistent effects | Provider command | Consumer command |
|---|---|---|---|---|---|
| FreeAI 1.0.0 / proxy | native chat JSON | upstream call exact path/body; client 200 body and x-request-id | one call | component/e2e test | client assertion test |
| FreeAI 1.0.0 / proxy | native stream SSE including late error | exact status/content-type/event order | one call, no retry | component/e2e test | stream assertion |
| FreeAI 1.0.0 / proxy | Messages/Responses/Gemini | 400 unsupported_feature | zero upstream calls | component/e2e test | error assertion |
| FreeAI 1.0.0 / proxy | 401/403/413/429/502/503/504 | mapped status, retry-after preserved | one call, no rotation | component/e2e test | error assertion |
| Proxy API / clients | opencode/pi model config | ap-freeai present only when enabled and list available | zero writes | unit/e2e test | dialect/consumer test |
| CLI contract | login freeai positive/negative/help | exit 0/1/2 per contract; key hidden | one account or zero | CLI test | operator automation fixture |

## Protocol-specific obligations

For HTTP: re-verify status, response media type, required headers (`x-request-id`, `retry-after`), body schema, method, auth header and no unintended side effects. For SSE: preserve chunks/order without reserialization and do not add retry. For CLI: preserve existing exit code/stdout/stderr and hidden prompt policy. Explicit exclusions: no GraphQL, event protocol or file format change; no pagination contract in FreeAI OpenAPI.

## Consumer clearance and reversal binding

Consumers: existing opencode/pi clients do not see FreeAI unless enabled; no migration notice needed because provider list is additive and existing entries unchanged. Observed old-version use: existing e2e/baseline tests will be run on base and after change; if any client config byte changes for existing providers, hold and fix. Reverse route: remove FreeAI package/wiring and restore core provider list; existing clients continue with previous providers; no persisted schema or data migration is added (an extra account in accounts.json is ignored by previous code if present, verify). Last safe state: base commit.

## Contract acceptance commands

Unbound until implementation. Planned: focused FreeAI unit/component/e2e tests, `bun run typecheck`, `bun run test:arch`, `bun run coverage`, `bun run test:e2e`, `bun run coverage:merged`, `bun run verify`, `bun run lint:docs`, docs-in-step unit test, and granularity report. Expected exit 0, failed cases 0, unsupported combinations rejected, no provider config regression, no secret in output. Live operator run with real key is not a repository cutover gate and remains user-owned.

## Failed cutover recovery

Failure at new provider wiring: disable/remove freeai entry in proxy config (operator-controlled) or revert wiring commit in worktree/main; existing provider paths unchanged. Failure at CLI login: no account write; repeat after correcting key. Failure at client config: remove generated config/providers entry and reload client; no persistent schema migration. Authority: main session with user approval for git changes; never mutate live accounts except through existing login. Re-run old/new consumer conformance and state integrity checks after reversal.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-contract-test-cases.drawio | sequence | Sequence: FreeAI contract compatibility | none | top |
