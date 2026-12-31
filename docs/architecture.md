# Architecture

The daemon, its layers, its ports and adapters, its external dependencies and its failure modes. The normative rules
are in [AGENTS.md](../AGENTS.md); the routes, fields and per-provider behaviour are in the
[reference documentation](reference/2026-10-17-19-26-proxy-api.md).

## 1. Product tree

| Workspace | Directory | Role |
|---|---|---|
| `@accounts-proxy/core` | `packages/core` | the domain model and every port; pure TypeScript, no I/O |
| `@accounts-proxy/dialect-anthropic` | `packages/dialect-anthropic` | the Anthropic Messages codec: route prefix, error envelope, model list |
| `@accounts-proxy/dialect-openai` | `packages/dialect-openai` | the OpenAI codec for Chat Completions and Responses |
| `@accounts-proxy/dialect-gemini` | `packages/dialect-gemini` | the Gemini codec: `generateContent`, `streamGenerateContent`, `countTokens`, Google error shape |
| `@accounts-proxy/dialect-opencode` | `packages/dialect-opencode` | the opencode v2 configuration document and its variants |
| `@accounts-proxy/dialect-pi` | `packages/dialect-pi` | the pi `models.json` document, the pi well-known manifest and pi's thinking rules |
| `@accounts-proxy/provider-claude` | `packages/provider-claude` | the `claude` subscription provider: OAuth, session renewal, request envelope, native Messages and count-tokens cells |
| `@accounts-proxy/provider-antigravity` | `packages/provider-antigravity` | the `antigravity` provider: Google OAuth, Cloud Code Assist envelope, Gemini and Messages cells, trajectory state, quota |
| `@accounts-proxy/provider-relay-agy` | `packages/provider-relay-agy` | the `relay-agy` provider: the shared Google account's client relay — trajectory snapshot, one 401 rotation, geo-gate retries, the Cloud Code Assist envelope, the translated turn |
| `@accounts-proxy/provider-openai` | `packages/provider-openai` | the `openai` provider: ChatGPT-plan OAuth with ID-token verification, Responses cell, zstd request bodies |
| `@accounts-proxy/provider-gateway` | `packages/provider-gateway` | the shared base for API-key gateways: key session, catalog, provider, key login |
| `@accounts-proxy/provider-openrouter` | `packages/provider-openrouter` | the `openrouter` gateway: PKCE browser login, key login, catalog, quota |
| `@accounts-proxy/provider-opencode` | `packages/provider-opencode` | the `opencode` and `opencode-go` gateways over one OpenCode Console session: device login, key login, catalog |
| `@accounts-proxy/provider-cheaper-inference` | `packages/provider-cheaper-inference` | the `cheaper-inference` gateway: key login, catalog, quota |
| `@accounts-proxy/provider-freeai` | `packages/provider-freeai` | the `freeai` gateway: key login, catalog with built-in free models, native OpenAI Chat Completions only |
| `@accounts-proxy/proxy` | `apps/proxy` | the daemon and the command line: application services, adapters, composition root, entry point |
| `@accounts-proxy/pi-extension` | `apps/pi-extension` | the pi extension: discovery, token, provider registration inside pi's Node.js process |
| `@accounts-proxy/test-support` | `tests/support` | fakes, replay upstreams, temporary directories, the JSON Schema checker |
| `@accounts-proxy/scripts` | `scripts` | the gates, the evidence scripts, the recon facility and the documentation generator |

`packages/*/tests/reference/plugin-<sha>/` holds byte-identical copies of the source plugins the wire laws were taken
from; they are read only by parity tests ([AGENTS.md](../AGENTS.md) §2).

## 2. Architecture tree

Every source file sits in one layer, recognised by its path ([AGENTS.md](../AGENTS.md) §2):

```
packages/<workspace>/src/domain            pure domain rules
packages/<workspace>/src/ports/inbound     abstractions an inbound adapter drives
packages/<workspace>/src/ports/outbound    abstractions an outbound adapter implements
apps/<app>/src/application                 use cases over the ports
apps/<app>/src/adapters/inbound            entry points: HTTP, CLI, process signals, codecs
apps/<app>/src/adapters/outbound           I/O: files, locks, network, browser, terminal
apps/<app>/src/composition                 the composition root: the only place adapters are constructed
apps/<app>/src/main                        the process entry point
```

Imports follow one direction, enforced by `tests/arch/architecture.test.ts`:

| Layer | May import |
|---|---|
| domain | domain |
| ports | domain, ports |
| application | domain, ports |
| adapters/inbound | domain, ports/inbound, adapters/inbound |
| adapters/outbound | domain, ports/outbound, adapters/outbound |
| composition | every layer |
| main | composition |

External imports (`node:*`, third-party) are allowed only in adapters, composition and main. Every import of the
repository's own code uses the `@accounts-proxy/<workspace>/<subpath>.ts` alias; barrel imports and relative imports
are rejected.

## 3. Modules

### 3.1 `packages/core`

`src/domain/` holds the model every layer shares:

| Module | Responsibility |
|---|---|
| `models.ts` | the provider ids, dialects, wire formats and model address rules |
| `errors.ts` | the `ProxyError` tree; each error carries its HTTP status, code and message |
| `config.ts` | the configuration document, its defaults and validation; `DEFAULT_PORT` |
| `wire.ts` | the raw request and response shapes, the dropped-header rule, the upstream idle timeout |
| `accounts.ts` | stored credentials, expiry buffers and the renewal retry window |
| `api-key.ts`, `device-flow.ts`, `oauth-flow.ts` (`services/`) | the key, device-code and OAuth rules shared by the providers |
| `models.ts`, `model-details.ts`, `model-list.ts`, `client-connection.ts` | catalogs, detailed model records, the format a client should use |
| `exchange-log.ts`, `usage.ts`, `spend-summary.ts` | what an exchange record holds, token usage, the spend aggregation |
| `json.ts`, `services/json-body.ts`, `services/event-stream.ts`, `services/base64url.ts`, `services/constant-time.ts`, `services/error-message.ts`, `services/google-error.ts`, `services/model-address.ts` | shared pure helpers |
| `opencode-client.ts` | the opencode client's own header and session-id rules |

`src/ports/inbound/` declares what an entry point may ask for: `access.ts` (token check), `accounts.ts` (login, account
administration, quota), `daemon.ts` (status), `diagnostics.ts` (error reporting), `dialect.ts` (a codec), `exchange-log.ts`
(the exchange record sink and scope), `opencode.ts`, `pi.ts`, `routing.ts` (passthrough, model description, refresh,
health), `spend.ts`.

`src/ports/outbound/` declares every external dependency: `api-key.ts`, `config.ts`, `credentials.ts`, `device.ts`,
`exchange-log.ts`, `model-list-cache.ts`, `model-reference.ts`, `oauth.ts`, `provider.ts`, `proxy-token.ts`, `session.ts`,
`spend-log.ts`, `state.ts`, `system.ts` (clock, random, timer, hash, logger, browser, console mirror, lock), `transport.ts`,
`usage.ts`.

### 3.2 Dialect packages

| Module | Responsibility |
|---|---|
| `dialect-anthropic/adapters/inbound/anthropic-codec.ts` | prefix `/anthropic`; `POST /v1/*`, `GET /v1/models`; Anthropic error envelope |
| `dialect-openai/adapters/inbound/openai-codec.ts` | prefix `/openai`; `POST /v1/chat/completions`, `POST /v1/responses`, `GET /v1/models`; OpenAI error envelope |
| `dialect-gemini/adapters/inbound/gemini-codec.ts` | prefix `/gemini`; `POST /v1beta/models/{model}:{method}`, `GET /v1beta/models`; Google error envelope |
| `dialect-opencode/adapters/inbound/opencode-config-codec.ts`, `opencode-variants.ts` | `GET /opencode/config.json`: one `ap-<provider>` per provider, variants from opencode's rules |
| `dialect-pi/adapters/inbound/pi-config-codec.ts`, `pi-thinking.ts` | `GET /pi/models.json` and `GET /.well-known/pi`; per-model `api` and `baseUrl`; pi's thinking rules |

### 3.3 Provider packages

Each provider package has `domain/` (the provider's own rules and constants), `ports/outbound/` (provider-internal
abstractions) and `adapters/outbound/` (the implementations).

| Provider | Adapters | Responsibility |
|---|---|---|
| `provider-claude` | `claude-oauth-client.ts`, `claude-session.ts`, `claude-identity.ts`, `claude-catalog.ts`, `claude-subscription-provider.ts` | Claude subscription OAuth, token renewal under a lock, the identity envelope, the Messages and count-tokens cells, the model list |
| `provider-antigravity` | `google-oauth-client.ts`, `antigravity-api-client.ts`, `antigravity-session.ts`, `antigravity-state.ts`, `antigravity-runner.ts`, `antigravity-native.ts`, `antigravity-catalog.ts`, `antigravity-quota.ts`, `antigravity-provider.ts`, `with-active.ts` | Google OAuth, the Cloud Code Assist envelope, the Gemini and Messages cells, trajectory and thought-signature state, quota reporting |
| `provider-openai` | `openai-oauth-client.ts`, `jwks-id-token-verifier.ts`, `openai-session.ts`, `openai-identity.ts`, `openai-catalog.ts`, `openai-provider.ts` | ChatGPT-plan OAuth with a signed ID token, the Responses cell, zstd request bodies |
| `provider-relay-agy` | `relay-agy-upstream.ts`, `relay-agy-provider.ts`, `relay-agy-catalog.ts`, `relay-agy-signature.ts` | the client relay: the ported trajectory, envelope, alias and translation rules in `domain/`, the upstream generation through the `antigravity` session and API client, the model list, the thought-signature capture and replay |
| `provider-gateway` | `gateway-key-session.ts`, `gateway-catalog.ts`, `gateway-provider.ts`, `gateway-key-login.ts` | the shared gateway base: one key per gateway, the vendor's model list, the vendor's cells, key login |
| `provider-openrouter` | `openrouter-oauth-client.ts`, `openrouter-key-login.ts`, `openrouter-catalog-source.ts`, `openrouter-quota.ts` | PKCE browser login, key login, catalog, quota |
| `provider-opencode` | `opencode-console-client.ts`, `opencode-session.ts`, `opencode-logins.ts`, `opencode-catalog-source.ts` | one OpenCode Console account for `opencode` and `opencode-go`, device login (RFC 8628), key login, catalog |
| `provider-cheaper-inference` | `cheaper-inference-adapters.ts` | key login, catalog, quota |
| `provider-freeai` | `freeai-adapters.ts` | key login, catalog, `FREEAI_SPEC` and built-in model constants |

The vendor-specific wire laws these adapters implement are listed in [AGENTS.md](../AGENTS.md) §3 with the plugin source
of each.

### 3.4 `apps/proxy`

`src/application/` holds the use cases:

| Module | Responsibility |
|---|---|
| `passthrough-service.ts` | `PassthroughService`: resolve the model address, check the provider's native formats, forward; `HealthService` |
| `access-service.ts` | the constant-time proxy-token check |
| `login-service.ts` | every sign-in: browser with a loopback redirect, device code, hidden key prompt, manual code |
| `account-services.ts` | account listing, selection and removal; quota reporting |
| `describe-models-service.ts`, `list-models-service.ts`, `refresh-models-service.ts`, `request-model-refresh-service.ts`, `warm-models-service.ts` | the detailed model records, the model lists, the refresh through a running daemon, the startup fetch |
| `client-exchange-service.ts`, `daemon-console-service.ts`, `daemon-status-service.ts`, `error-reporter.ts` | the exchange record of one client request, the console copy of the log, the daemon status, error reporting |
| `spend-report-service.ts` | the `cost` report over the usage log |

`src/adapters/inbound/` holds the entry points:

| Module | Responsibility |
|---|---|
| `http/route-handler.ts` | the route table, the token check, the codec choice, the dialect error shape |
| `http/node-http-server.ts` | the `node:http` server, the body limit (`MAX_BODY_BYTES`), `EADDRINUSE` as `PortInUseError` |
| `http/logging-http-handler.ts` | the exchange record around one HTTP request |
| `cli/command.ts`, `command-line-driver.ts`, `help-text.ts`, `help-command.ts` | the command tree, argument parsing, help rendering, exit codes |
| `cli/commands/*.ts` | `login`, `account`, `quota`, `models`, `opencode-config`, `pi-config`, `serve`, `token`, `status`, `cost`, `help` |
| `process-shutdown-signal.ts` | `SIGINT` and `SIGTERM` as a normal shutdown |
| `driver.ts`, `server.ts` | the driver and server abstractions |

`src/adapters/outbound/` holds the I/O:

| Module | Responsibility |
|---|---|
| `fetch-transport.ts`, `logging-transport.ts` | `fetch` with the upstream idle timeout; the exchange record around one upstream call |
| `file-stores.ts` | `accounts.json` (`AccountsFileStore`), `state/` (`FileKeyValueStore`), `token.json` (`FileProxyTokenStore`) |
| `file-lock.ts` | the cross-process lock, with `staleMs`, `timeoutMs` and `pollMs` |
| `yaml-config-file.ts` | `proxy.yaml` through `Bun.YAML`; a missing file means every provider is disabled |
| `log-files.ts` | the rotating proxy and usage logs, with retention under the lock |
| `exchange-log-file.ts` | the JSON-lines exchange sink and the async scope that carries the request id |
| `system.ts` | the clock, random, timer, hash and stream logger |
| `console-mirror.ts` | the terminal copy of the log |
| `browser-launcher.ts`, `loopback-callback-server.ts`, `terminal-manual-code.ts`, `terminal-secret-prompt.ts` | the sign-in I/O: browser, loopback redirect, pasted code, hidden key |
| `logging-login.ts` | the exchange record around the sign-in I/O |
| `model-reference-catalog.ts`, `builtin-model-reference.ts` | the reference catalog `models.opencode.ai` and its built-in fallback |
| `spend-log-reader.ts` | the usage log reader behind `cost` |
| `zstd-content-encoder.ts` | the zstd request body of the Responses cell |

`src/composition/container.ts` is the only place concrete adapters are constructed. It decides the data directory, the
accounts file, the enabled providers, the upstream seams of the hermetic tests, and wires the graph, the routes and the
command tree. `src/main/cli.ts` passes the real process to it and returns its exit code.

### 3.5 `apps/pi-extension`

`application/register-providers.ts` reads the proxy's well-known manifest, fetches the token through the command the
manifest names, and registers one pi provider per proxy provider. `adapters/outbound/` holds the HTTP discovery, the
token source and the pi host. It runs in pi's own Node.js process and uses no Bun API
(`tests/arch/pi-extension-runtime.test.ts`). The pi design and its use cases are in
[design/2026-11-15-23-52-pi-compatibility-product.md](design/2026-11-15-23-52-pi-compatibility-product.md) and
[design/2026-11-15-23-52-pi-compatibility-architecture.md](design/2026-11-15-23-52-pi-compatibility-architecture.md).

### 3.6 Gates and scripts

`scripts/gate/` holds the checks `bun run verify` runs: `run-tests.ts` (tiers), `coverage-report.ts`,
`merge-coverage.ts`, `verify.ts`, `lint-docs.ts`, `granularity-report.ts`, `e2e-deferred.ts`. `scripts/recon/` holds the
isolated reference-client sandbox, the capture addon and the parity comparison. `scripts/evidence/` holds the live
evidence programs. `scripts/docs/` generates the models reference.

## 4. Ports and adapters

Every inbound entry point is an adapter behind an inbound port; every external dependency is an outbound port with one
adapter. The composition root passes abstractions, never concrete classes.

| Inbound port | Implementation | File |
|---|---|---|
| `AccessPort` | `AccessService` | `apps/proxy/src/application/access-service.ts` |
| `PassthroughPort`, `HealthPort` | `PassthroughService`, `HealthService` | `apps/proxy/src/application/passthrough-service.ts` |
| `DescribeModelsPort`, `RefreshModelsPort` | `DescribeModelsService`, `RefreshModelsService` | `apps/proxy/src/application/` |
| `LoginPort`, `AccountAdminPort`, `UsagePort` | `LoginService`, `AccountAdminService`, `UsageService` | `apps/proxy/src/application/` |
| `DaemonStatusPort`, `SpendReportPort` | `DaemonStatusService`, `SpendReportService` | `apps/proxy/src/application/` |
| `DialectCodecPort` | `AnthropicCodec`, `OpenAiCodec`, `GeminiCodec` | `packages/dialect-*/src/adapters/inbound/` |
| `OpencodeConfigPort`, `PiConfigPort` | `OpencodeConfigCodec`, `PiConfigCodec` | `packages/dialect-opencode`, `packages/dialect-pi` |

| Outbound port | Adapter | File |
|---|---|---|
| `HttpTransportPort` | `FetchTransport`, wrapped by `LoggingTransport` | `apps/proxy/src/adapters/outbound/` |
| `CredentialStorePort` | `AccountsFileStore` | `apps/proxy/src/adapters/outbound/file-stores.ts` |
| `StatePort` | `FileKeyValueStore` | `apps/proxy/src/adapters/outbound/file-stores.ts` |
| `ProxyTokenPort` | `FileProxyTokenStore` | `apps/proxy/src/adapters/outbound/file-stores.ts` |
| `LockPort` | `FileLock` | `apps/proxy/src/adapters/outbound/file-lock.ts` |
| `ConfigSourcePort` | `YamlConfigFile` | `apps/proxy/src/adapters/outbound/yaml-config-file.ts` |
| `ClockPort`, `RandomPort`, `TimerPort`, `HashPort`, `LoggerPort` | `SystemClock`, `CryptoRandom`, `SystemTimer`, `NodeHash`, `StreamLogger` | `apps/proxy/src/adapters/outbound/system.ts` |
| `BrowserLauncherPort`, `ConsoleMirrorPort` | `SystemBrowserLauncher`, `TerminalMirror` | `apps/proxy/src/adapters/outbound/` |
| `ExchangeSinkPort`, `ExchangeScopePort` | `StreamExchangeSink`, `AsyncExchangeScope` | `apps/proxy/src/adapters/outbound/exchange-log-file.ts` |
| `ContentEncoderPort`, `ContentDecoderPort` | `ZstdContentEncoder`, `ZstdContentDecoder` | `apps/proxy/src/adapters/outbound/zstd-content-encoder.ts` |
| `ProviderPort` | `ClaudeSubscriptionProvider`, `AntigravityProvider`, `OpenAIProvider`, `GatewayProvider`, `RelayAgyProvider` | `packages/provider-*/src/adapters/outbound/` |
| `OAuthClientPort` | `ClaudeOAuthClient`, `GoogleOAuthClient`, `OpenAIOAuthClient`, `OpenRouterOAuthClient` | `packages/provider-*/src/adapters/outbound/` |
| `ApiKeyLoginPort`, `DeviceLoginClientPort` | gateway key logins, `OpencodeDeviceLogin` | `packages/provider-{gateway,openrouter,opencode,cheaper-inference,freeai}/src/adapters/outbound/` |
| `ModelListCachePort` | the provider model lists, `ModelReferenceList` | `packages/provider-*/src/adapters/outbound/`, `apps/proxy/src/adapters/outbound/model-reference-catalog.ts` |
| `ModelReferencePort` | `ModelReferenceCatalog` | `apps/proxy/src/adapters/outbound/model-reference-catalog.ts` |
| `UsageReporterPort` | `AntigravityQuota`, `OpenRouterQuota`, `CheaperQuota` | `packages/provider-*/src/adapters/outbound/` |
| `SpendLogPort` | `SpendLogReader` | `apps/proxy/src/adapters/outbound/spend-log-reader.ts` |

## 5. Request flow

1. `NodeHttpServer` accepts a request on `127.0.0.1` and reads at most `MAX_BODY_BYTES`.
2. `RouteHandler` matches `/health`, `/.well-known/opencode`, `/.well-known/pi`, the proxy's own routes
   (`/proxy/v1/models`, `/proxy/v1/models/refresh`, `/opencode/config.json`, `/pi/models.json`) and the three dialect
   prefixes. A path outside every one of them answers `404 not_found`.
3. Every route except `/health` and the two well-known manifests needs the proxy token, read from `Authorization:
   Bearer`, `x-api-key`, `x-goog-api-key` or `?key=` and compared in constant time
   (`apps/proxy/src/adapters/inbound/http/route-handler.ts`).
4. `PassthroughService` resolves the model address (alias table, then `<provider>/<model>`), finds the provider, and
   asks it for the model's native formats. A format the model does not accept answers `400 unsupported_feature`; a
   provider that is not enabled answers `503 provider_disabled`.
   `relay-agy` accepts all four formats on every model and translates the caller's turn through the real client's own
   transport ([AGENTS.md](../AGENTS.md) §1 relay law): the caller's format becomes Gemini at the outbound seam and the
   Gemini answer becomes the caller's own shape at the inbound seam.
5. The provider's adapter sends the request to the upstream host, renews an expiring token first under the renewal
   lock, and returns the answer as a stream or as a body.
6. The dialect codec shapes the error answer. The proxy's own routes and unmatched paths answer
   `{error: {code, message}}`.
7. When `logs.usage` is on, `LoggingHttpHandler` and `LoggingTransport` write one record per client and upstream
   exchange, with credentials redacted, to `logs/<UTC day>-<pid>-usage.jsonl`.

## 6. External dependencies

| Dependency | Used for | Where |
|---|---|---|
| Bun 1.4.2 | runtime, package manager, `Bun.YAML`, `bun build`, `Bun.spawn` | `package.json`, `apps/proxy/src/adapters/outbound/yaml-config-file.ts`, `apps/proxy/src/composition/container.ts` |
| `node:*` | HTTP server and client streams, filesystem, paths, process signals | adapters, composition, main |
| `winston` 3.19.0, `winston-daily-rotate-file` 5.0.0 | the rotating log files | `apps/proxy/src/adapters/outbound/log-files.ts` |
| `https://api.anthropic.com` | Claude Messages and count-tokens | `packages/provider-claude/src/domain/constants.ts` |
| `https://daily-cloudcode-pa.googleapis.com` | Antigravity Cloud Code Assist, shared by the `relay-agy` client relay | `packages/provider-antigravity/src/domain/constants.ts` |
| `https://api.openai.com`, `https://auth.openai.com` | OpenAI Responses and ChatGPT-plan sign-in | `packages/provider-openai/src/domain/constants.ts` |
| `https://openrouter.ai/api/v1` | OpenRouter inference and models | `packages/provider-openrouter/src/domain/openrouter.ts` |
| OpenCode Console (`opencode.ai`) | `opencode` and `opencode-go` inference, device login, key check | `packages/provider-opencode/src/domain/opencode.ts` |
| Cheaper Inference API origin | `cheaper-inference` inference and models | `packages/provider-cheaper-inference/src/domain/cheaper-inference.ts` |
| `https://www.freeai.com/api/v1` | `freeai` Chat inference and models | `packages/provider-freeai/src/domain/freeai.ts` |
| `https://models.opencode.ai/api.json` | the reference model catalog, shared by the OpenCode catalogs and the detailed list | `apps/proxy/src/adapters/outbound/model-reference-catalog.ts` |
| `@anthropic-ai/sdk` 0.133.0, `@google/genai` 2.28.0, `openai` 7.32.0 | e2e and live clients only, never runtime | `apps/proxy/package.json` `devDependencies` |

No provider package and no dialect package has a runtime dependency outside the workspace
(`packages/*/package.json`).

The hermetic tests replace every upstream host with `ACCOUNTS_PROXY_TEST_UPSTREAM_*`, and each value must be an
`http://127.0.0.1:<port>` origin; any other value is fatal, so a production configuration cannot be redirected
(`apps/proxy/src/composition/container.ts`).

## 7. Failure modes

### 7.1 Request errors

| Condition | Answer | Defined in |
|---|---|---|
| missing or wrong proxy token | `401 unauthorized` | `packages/core/src/domain/errors.ts` |
| unknown provider, model or account | `404 unknown_model`, `404 unknown_account` | same |
| no route for the method and path | `404 not_found` | same |
| body over `MAX_BODY_BYTES` | `413 payload_too_large` | same |
| model does not accept the request's format | `400 unsupported_feature`, naming the formats it accepts | `apps/proxy/src/application/passthrough-service.ts` |
| provider not enabled in `proxy.yaml` | `503 provider_disabled` | `packages/core/src/domain/errors.ts` |
| stored credential rejected; the account needs a new login | `401 provider_auth_required` | same |
| upstream quota or rate limit | `429 quota_exhausted`, `retry-after` forwarded; no account rotation | same, [AGENTS.md](../AGENTS.md) §4 |
| upstream did not answer within the idle timeout | `504 upstream_timeout` | `packages/core/src/domain/wire.ts` |
| upstream unreachable or failing | `502 upstream_unreachable`, or `upstream_error` with the upstream status | `packages/core/src/domain/errors.ts` |
| any other error | `500 internal_error`; the stack goes to the log, never to the client | `apps/proxy/src/adapters/inbound/http/route-handler.ts` |

A client that abandons a request is not an error: the abort is neither logged as a failure nor answered
(`apps/proxy/src/adapters/inbound/http/route-handler.ts`).

### 7.2 Startup and renewal failures

| Condition | Behaviour |
|---|---|
| port already in use | `PortInUseError`, fatal, naming the address and `proxy.yaml` (`apps/proxy/src/adapters/inbound/http/node-http-server.ts`) |
| invalid `proxy.yaml` | `ConfigError` naming the key or the YAML error; the daemon does not start (`packages/core/src/domain/config.ts`) |
| invalid `accounts.json` | an error naming the file; it is never overwritten ([AGENTS.md](../AGENTS.md) §4) |
| renewal lock held by another process | waits until `timeoutMs`; a lock older than `staleMs` is broken (`apps/proxy/src/adapters/outbound/file-lock.ts`) |
| a hand edit of `accounts.json` during a write | the lock is re-read before the rename and the edit is kept |
| rejected refresh | the account is marked `needsLogin` and answers a fast `401` until a new login ([AGENTS.md](../AGENTS.md) §4) |
| transient renewal failure | a still-valid token is kept for `RENEWAL_RETRY_AFTER_MS` |
| a model list fetch fails | the kept list is served past its age, retried after `MODEL_LIST_RETRY_MS`, and the failure is logged |
| a log rotation error | the sweep runs under the same lock; the process waits for it before it exits |

## 8. Where the rules live

[AGENTS.md](../AGENTS.md) is the normative statement of the architecture, wire, behaviour, test and documentation laws.
`tests/arch/` enforces the layer, import, alias, credential and naming laws; `apps/proxy/tests/unit/docs-in-step.test.ts`
keeps the reference documents, the architecture diagram and the README matrix in step with the code. The decisions those
laws came from, with their dates and commits, are in [decisions.md](decisions.md).
