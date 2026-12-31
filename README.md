# accounts-proxy

A local daemon on `127.0.0.1` that serves the Anthropic Messages, OpenAI Chat Completions, OpenAI Responses and Gemini
`generateContent` formats, and routes each request to one of nine providers: the subscription accounts `claude`,
`antigravity`, `relay-agy` and `openai`, and the API-key gateways `openrouter`, `opencode`, `opencode-go`,
`cheaper-inference` and `freeai` ([AGENTS.md](AGENTS.md) §1,
[providers reference](docs/reference/2026-10-17-19-26-providers.md)).

## Why it exists

Existing command-line tools and SDKs each expect one provider's endpoint and one credential. The proxy gives them a
single loopback endpoint that reuses the accounts the machine has already signed in to, keeps every credential in one
file that no client can read, and answers in the client's own error format. A model accepts only the formats its
provider serves natively; any other format answers `400 unsupported_feature`, except `relay-agy`, which accepts all
four formats and translates the turn at its seam ([relay law](AGENTS.md) §1). Quota errors are surfaced with
`retry-after` and there is no automatic account rotation ([AGENTS.md](AGENTS.md) §4).

## How it works

![Architecture overview: local proxy, request flow and all nine providers](docs/architecture-overview.drawio.svg)

Each client calls one loopback endpoint with the proxy token and its own format (Anthropic Messages, OpenAI Chat
Completions, OpenAI Responses or Gemini `generateContent`). The daemon authenticates the token, resolves the model as
`<provider>/<model>` or a `proxy.yaml` alias, refuses a disabled provider (`503 provider_disabled`) and refuses a
format the model does not serve natively (`400 unsupported_feature`, with no translation except `relay-agy`). It then
loads the provider's credential from `<data>/accounts.json`, applies that provider's wire rules and forwards the turn.
An upstream error keeps its status and `retry-after`; there is no automatic account rotation. The same daemon serves
`GET /opencode/config.json` and `GET /pi/models.json` with one `ap-<provider>` for each enabled provider, including
`ap-freeai` ([API reference](docs/reference/2026-10-17-19-26-proxy-api.md), [architecture](docs/architecture.md)).

## Prerequisites

- Bun 1.4.2, the runtime and package manager (`package.json`, [AGENTS.md](AGENTS.md) §6). The workspace uses no other
  build tool.
- Git, to clone the repository.
- A browser, for the provider sign-ins. Each subscription provider also needs `acknowledgeTermsRisk: true` in the
  configuration, because its terms restrict third-party use (`config/proxy.example.yaml`).

## Install

```sh
git clone https://github.com/mavasbel-devtools/accounts-proxy
cd accounts-proxy
bun install
```

`bun.lock` pins every dependency.

## Configure

Copy the example configuration to the data directory and edit it:

```sh
mkdir -p .cache
cp config/proxy.example.yaml .cache/proxy.yaml
```

`config/proxy.example.yaml` documents every key: `port` (default 4141), `providers.<id>.enabled`,
`providers.<id>.acknowledgeTermsRisk`, `aliases`, `modelListMaxAgeMinutes` and `logs`. Every provider starts only with
`providers.<id>.enabled: true`; the four subscription providers (`claude`, `antigravity`, `relay-agy`, `openai`) also
need `acknowledgeTermsRisk: true`. The daemon reads `<repo>/.cache/proxy.yaml`; `ACCOUNTS_PROXY_HOME` moves the whole
data directory, and `ACCOUNTS_PROXY_ACCOUNTS_FILE` moves the accounts file alone
(`apps/proxy/src/composition/container.ts`, `defaultHome` and `accountsFileOf`). Without a `proxy.yaml` every provider
is disabled (`apps/proxy/src/adapters/outbound/yaml-config-file.ts`).

Everything the proxy writes stays in the data directory: `accounts.json` (0600), `token.json`, `state/`, `locks/` and
`logs/` ([AGENTS.md](AGENTS.md) §4, "Own data"). The directory is `.cache/`, which git ignores.

## Connect providers

All commands run from the repository root. The example configuration enables all nine providers; sign in to the ones
you plan to use:

| Provider | Kind | Sign-in command | Notes |
|---|---|---|---|
| `claude` | subscription | `bun run proxy login claude` | Browser OAuth; `--manual` prints a code for a headless host. Requires `acknowledgeTermsRisk: true`. |
| `antigravity` | subscription | `bun run proxy login antigravity` | Google browser OAuth; creates the Google account used by `antigravity` and `relay-agy`. Requires `acknowledgeTermsRisk: true`. |
| `relay-agy` | subscription relay | none of its own | Reuses the `antigravity` account and pool (`account list/use/remove relay-agy` act on the `antigravity` accounts); `login relay-agy` has no client and answers 503 `provider_disabled`. Requires `acknowledgeTermsRisk: true`. |
| `openai` | subscription | `bun run proxy login openai` | Browser sign-in with ChatGPT; `--new` registers another account. Requires `acknowledgeTermsRisk: true`. |
| `openrouter` | API-key gateway | `bun run proxy login openrouter` | Browser PKCE yields an API key; `--manual` is the headless page, `--key` reads an existing key at a hidden prompt. |
| `opencode` | API-key gateway | `bun run proxy login opencode` | OpenCode Console device login; `--key` reads a service-account key at a hidden prompt. Shared with `opencode-go`. |
| `opencode-go` | API-key gateway | none of its own | Reuses the `opencode` Console account (the workspace needs a Go subscription). |
| `cheaper-inference` | API-key gateway | `bun run proxy login cheaper-inference` | API key at a hidden prompt, checked against the provider. |
| `freeai` | API-key gateway | `bun run proxy login freeai` | FreeAI API key at a hidden prompt, checked with `GET /models`; native OpenAI Chat Completions only. |

### FreeAI first-run check

Create a FreeAI API token at `https://www.freeai.com/settings/api`, enable the provider in `.cache/proxy.yaml`, and
sign in at the hidden prompt:

```yaml
providers:
  freeai:
    enabled: true
```

```sh
bun run proxy login freeai
bun run proxy models freeai
bun run proxy opencode-config   # ap-freeai appears when enabled and its catalog is not unavailable
bun run proxy pi-config         # the same provider as ap-freeai for pi
```

Send a native OpenAI Chat Completions turn to `http://127.0.0.1:4141/openai/v1/chat/completions` with model
`freeai/auto/coding:free` (or another model from `bun run proxy models freeai`). Other formats answer
`400 unsupported_feature` before any upstream call. The upstream `x-request-id` is forwarded on answers. A `401` keeps
the vendor's answer unchanged: re-run `bun run proxy login freeai` with a valid key. A `429` keeps `retry-after`; there
is no automatic account rotation. A vendor `model_not_free` error or any other vendor error keeps its status and body.
The key is never printed; the full FreeAI contract is in the
[providers reference](docs/reference/2026-10-17-19-26-providers.md#freeai) and
[API capture](docs/reference/2026-12-30-14-31-freeai-api.md). Live vendor calls need the user's own FreeAI key and are
not part of the repository tests.

API keys are always entered at a hidden prompt, never as a command argument or environment variable. `account list`,
`account use` and `account remove` manage multiple accounts per provider; `relay-agy` accepts the same three commands
and shares the `antigravity` Google account pool (one store), while `login relay-agy` has no client. The upstream
model roster follows the active shared account and the measured Antigravity 2.42.0 hub client shape: the proxy sends
the hub User-Agent, the `x-aicode-account-track: consumer` header, the model-list body `{"project":"aicode-consumers"}`
and gzip-compressed turn requests, so `antigravity` and `relay-agy` list the active account's full roster, and
switching the active account changes both lists after `bun run proxy models --refresh`. The proxy never switches accounts by itself
on a 429. The full per-provider upstream, route and media rules are in the
[providers reference](docs/reference/2026-10-17-19-26-providers.md).

## Run

```sh
bun run proxy serve               # the daemon, on 127.0.0.1:4141
bun run proxy token               # the proxy token a client sends
bun run proxy status              # running state and enabled providers
bun run proxy models              # every enabled provider's models
```

`bun run proxy help` lists every command and its exit codes; the same help is available as
`bun run proxy help <command>`. The commands are `login`, `account`, `quota`, `models`, `opencode-config`,
`pi-config`, `serve`, `token`, `status`, `cost` and `help`
(`apps/proxy/src/adapters/inbound/cli/commands/proxy-commands.ts`).

## Connect clients

A model is `<provider>/<model>` or an alias from `proxy.yaml`. Point a client at the endpoint for its format and use
`bun run --silent proxy token` as the key:

| Client format | Base URL | Key carrier |
|---|---|---|
| Anthropic Messages | `http://127.0.0.1:4141/anthropic` (or `…/anthropic/v1`) | `x-api-key` |
| OpenAI Chat Completions, Responses | `http://127.0.0.1:4141/openai/v1` | `Authorization: Bearer` |
| Gemini `generateContent` | `http://127.0.0.1:4141/gemini` (or `…/gemini/v1beta`) | `x-goog-api-key` |

The exact base URLs, environment variables and per-format request fields are in the
[client setup reference](docs/reference/2026-10-17-19-26-client-setup.md) and the
[format fields reference](docs/reference/2026-10-17-19-26-format-fields.md). A model asked in a format it does not
accept answers `400 unsupported_feature`; `relay-agy` models accept all four formats.

### Environment variables for the pinned SDKs

```sh
export ANTHROPIC_BASE_URL=http://127.0.0.1:4141/anthropic
export ANTHROPIC_API_KEY=$(bun run --silent proxy token)
export OPENAI_BASE_URL=http://127.0.0.1:4141/openai/v1
export OPENAI_API_KEY=$(bun run --silent proxy token)
export GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:4141/gemini
export GEMINI_API_KEY=$(bun run --silent proxy token)
```

The model is still `<provider>/<model>`, given wherever the tool takes its model name. Each pinned SDK built with no
options reads these variables; a tool that sets its own base URL or key in code does not.

### opencode agent

**Well-known login (recommended).** opencode reads the proxy's `/.well-known/opencode`, runs the token command for
the key, keeps it in `ACCOUNTS_PROXY_TOKEN`, and loads `GET /opencode/config.json`:

```sh
opencode auth login http://127.0.0.1:4141
opencode models
opencode run -m ap-claude/claude-haiku-4-5-20251001 "Reply with OK."
```

- One opencode provider `ap-<provider>` exists per enabled proxy provider: `ap-claude`, `ap-antigravity`,
  `ap-relay-agy`, `ap-openai`, `ap-openrouter`, `ap-opencode`, `ap-opencode-go`, `ap-cheaper-inference`, `ap-freeai`.
- Every model carries its route, limits, media, price and opencode's own variants (`#low`, `#high`, …); `antigravity`
  and `relay-agy` have no variants because their thinking budget is the catalog's.
- The first `opencode models` right after login can show no `ap-` provider while opencode is still loading the
  configuration; the next call shows them.

**Static file.** `bun run proxy opencode-config > providers.json` prints the same document for a config file; its
`apiKey` is `{env:ACCOUNTS_PROXY_TOKEN}`, so export the token under that name. The full opencode setup and manual
provider table are in the [client setup reference](docs/reference/2026-10-17-19-26-client-setup.md).

### pi agent

Run these commands from the repository root with the daemon running. pi 1.5.2 or newer is required.

**Automatic (extension, recommended).** Install the extension shipped in this repository; pi records the path in
`~/.pi/agent/settings.json` and registers every provider at startup:

```sh
pi install "$(pwd)/apps/pi-extension"
pi --list-models ap-
pi -p --model ap-claude/claude/claude-haiku-4-5-20251001 "Reply with exactly: OK."
```

The extension reads the manifest at `ACCOUNTS_PROXY_URL` (default `http://127.0.0.1:4141`), runs the manifest's token
command once, keeps the token in `ACCOUNTS_PROXY_TOKEN` (an already-set value is kept), and calls
`pi.registerProvider` once per available provider. When the daemon is down it warns once on stderr and pi still starts
with no `ap-` provider. Try it without installing:

```sh
pi -e "$(pwd)/apps/pi-extension/src/main/extension.ts" --list-models ap-
```

**Static file.** `bun run proxy pi-config` prints the same document the daemon serves at `GET /pi/models.json`
(one provider `ap-<provider>` per proxy provider, every model with its own `api` and `baseUrl`). Write it to pi's own
file and export the token under the name the document's `apiKey` asks for:

```sh
bun run proxy pi-config > ~/.pi/agent/models.json   # re-run after catalog changes
bun run proxy token                                  # export it as ACCOUNTS_PROXY_TOKEN for the session
```

**Choosing a model.** Always address a model as `ap-<provider>/<provider>/<model>` or select the provider with
`--provider ap-<provider>`; a bare `openrouter/...` id resolves to pi's built-in OpenRouter provider, not the proxy.
Append the thinking suffix `:high` (or another level the model's `thinkingLevelMap` names) for a thinking turn; an
`ap-relay-agy` model takes no suffix, because pi sends no `thinkingConfig` there and the catalog's budget is used (the
same rule as `antigravity`):

```sh
pi --list-models ap-
pi -p --model ap-openrouter/openrouter/nvidia/nemotron-3.5-lightning:free "Reply with exactly: OK."
pi -p --model ap-relay-agy/relay-agy/gemini-3.5-flash-lite "Reply with exactly: OK."
```

Configuration rules P1–P7 are in the
[pi configuration rules reference](docs/reference/2026-11-16-13-12-pi-config-rules.md). Live pi verification runs
against the signed-in daemon with the providers enabled:

```sh
bun run test:live
ACCOUNTS_PROXY_LIVE=1 bun test apps/pi-extension/tests/live/pi-relay-agy.test.ts
```

## Test

| Command | What it runs |
|---|---|
| `bun run test` | the unit tier (`scripts/gate/run-tests.ts unit`) |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run test:arch` | the architecture laws in `tests/arch` |
| `bun run coverage` | unit, component and architecture tests with the 100 % coverage gate |
| `bun run test:e2e` | the end-to-end tier against replay upstreams |
| `bun run test:live` | the live tier against real accounts; never part of `verify` |
| `bun run lint:docs` | documentation links and names |
| `bun run verify` | the whole gate: typecheck, coverage, build, e2e, merged coverage, recon parity, docs lint, granularity |

The test tiers and the coverage and mutation rules are stated in [AGENTS.md](AGENTS.md) §5 and the
[architecture document](docs/architecture.md).

## Repository layout

| Path | What it holds |
|---|---|
| `packages/core` | the domain model and every port; no I/O |
| `packages/provider-*` | one provider each: domain rules and outbound adapters; `provider-gateway` is the shared base for the gateways |
| `packages/dialect-*` | the inbound codecs that read and write one wire format or client configuration |
| `apps/proxy` | the daemon and the command line: application services, inbound and outbound adapters, composition root, entry point |
| `apps/pi-extension` | the pi extension that registers the proxy's models inside pi |
| `tests/support` | shared test helpers, replay upstreams and fixtures |
| `tests/arch` | the architecture gates |
| `tests/fixtures` | committed captures and specs the tests replay |
| `scripts` | gates, evidence scripts and the recon facility |
| `config/proxy.example.yaml` | the documented configuration example |
| `docs` | the reference documentation, the architecture and decisions documents, issues |
| `dist/accounts-proxy.js` | the built bundle, produced by `bun run verify` |

The full module tree, the ports and adapters, and the failure modes are in
[docs/architecture.md](docs/architecture.md). The decisions still binding are in [docs/decisions.md](docs/decisions.md).

## Reference documentation

| Document | Content |
|---|---|
| [API reference](docs/reference/2026-10-17-19-26-proxy-api.md) | every route, its request fields, answers and error codes |
| [OpenAPI 3.1 document](docs/reference/2026-10-17-19-26-proxy-openapi.json) | the same routes as a machine-readable document |
| [Providers reference](docs/reference/2026-10-17-19-26-providers.md) | each provider: sign-in, upstream, native formats, limits |
| [Format fields reference](docs/reference/2026-10-17-19-26-format-fields.md) | which fields each format carries, and what each provider refuses |
| [Models reference](docs/reference/2026-10-17-19-26-models.md) | each provider's models and how a model's details are sourced |
| [Client setup reference](docs/reference/2026-10-17-19-26-client-setup.md) | base URLs, environment variables and SDK setup per client |

## Format × provider matrix

One row per inbound format, one column per provider. `native` means the provider serves that format itself; `—` means
the format answers `400 unsupported_feature`; `near-native` means the request is carried in the provider's own envelope;
`translated` means `relay-agy` accepts the format and translates the turn at its seam. The same matrix is drawn on the
architecture diagram's fourth page, and `apps/proxy/tests/unit/docs-in-step.test.ts` keeps the two equal.

| Inbound format \ Provider | claude | antigravity | relay-agy | openai | openrouter | opencode | opencode-go | cheaper-inference | freeai |
|---|---|---|---|---|---|---|---|---|---|
| Anthropic Messages | native | — | translated | — | native | native per model | native per model | native per model | — |
| OpenAI Chat Completions | — | — | translated | — | native | native per model | native per model | native per model | native |
| OpenAI Responses | — | — | translated | native | native | native per model | native per model | native per model | — |
| Gemini generateContent | — | near-native | translated | — | — | native per model | native per model | — | — |

## License

`package.json` declares `MIT`. The repository contains no `LICENSE` file, so the declared identifier is the only
license statement in the tree.
