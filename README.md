# accounts-proxy

A local daemon on `127.0.0.1` that serves the Anthropic Messages, OpenAI Chat Completions, OpenAI Responses and Gemini
`generateContent` formats, and routes each request to one of seven providers: the subscription accounts `claude`,
`antigravity` and `openai`, and the API-key gateways `openrouter`, `opencode`, `opencode-go` and `cheaper-inference`
([AGENTS.md](AGENTS.md) §1, [providers reference](docs/reference/2026-10-17-19-26-providers.md)).

## Why it exists

Existing command-line tools and SDKs each expect one provider's endpoint and one credential. The proxy gives them a
single loopback endpoint that reuses the accounts the machine has already signed in to, keeps every credential in one
file that no client can read, and answers in the client's own error format. A model accepts only the formats its
provider serves natively; any other format answers `400 unsupported_feature`, because the proxy does not translate
between formats (`apps/proxy/src/application/passthrough-service.ts`). Quota errors are surfaced with `retry-after` and
there is no automatic account rotation ([AGENTS.md](AGENTS.md) §4).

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
`providers.<id>.acknowledgeTermsRisk`, `aliases`, `modelListMaxAgeMinutes` and `logs`. The daemon reads
`<repo>/.cache/proxy.yaml`; `ACCOUNTS_PROXY_HOME` moves the whole data directory, and `ACCOUNTS_PROXY_ACCOUNTS_FILE`
moves the accounts file alone (`apps/proxy/src/composition/container.ts`, `defaultHome` and `accountsFileOf`). Without a
`proxy.yaml` every provider is disabled
(`apps/proxy/src/adapters/outbound/yaml-config-file.ts`).

Everything the proxy writes stays in the data directory: `accounts.json` (0600), `token.json`, `state/`, `locks/` and
`logs/` ([AGENTS.md](AGENTS.md) §4, "Own data"). The directory is `.cache/`, which git ignores.

## Run

All commands run from the repository root.

```sh
bun run proxy login claude        # sign in; opens the browser, --manual for a headless host
bun run proxy serve               # the daemon, on 127.0.0.1:4141
bun run proxy token               # the proxy token a client sends
bun run proxy models              # every enabled provider's models
```

`bun run proxy help` lists every command and its exit codes; the same help is available as
`bun run proxy help <command>`. The commands are `login`, `account`, `quota`, `models`, `opencode-config`,
`pi-config`, `serve`, `token`, `status`, `cost` and `help`
(`apps/proxy/src/adapters/inbound/cli/commands/proxy-commands.ts`).

Point a client at the endpoint for its format: `/anthropic`, `/openai` or `/gemini`, with `bun run proxy token` as the
key. The exact base URLs, environment variables and per-format request fields are in the
[client setup reference](docs/reference/2026-10-17-19-26-client-setup.md) and the
[format fields reference](docs/reference/2026-10-17-19-26-format-fields.md).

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
the format answers `400 unsupported_feature`; `near-native` means the request is carried in the provider's own envelope.
The same matrix is drawn on the architecture diagram's fourth page, and `apps/proxy/tests/unit/docs-in-step.test.ts`
keeps the two equal.

| Inbound format \ Provider | claude | antigravity | openai | openrouter | opencode | opencode-go | cheaper-inference |
|---|---|---|---|---|---|---|---|
| Anthropic Messages | native | — | — | native | native per model | native per model | native per model |
| OpenAI Chat Completions | — | — | — | native | native per model | native per model | native per model |
| OpenAI Responses | — | — | native | native | native per model | native per model | native per model |
| Gemini generateContent | — | near-native | — | — | native per model | native per model | — |

## License

`package.json` declares `MIT`. The repository contains no `LICENSE` file, so the declared identifier is the only
license statement in the tree.
