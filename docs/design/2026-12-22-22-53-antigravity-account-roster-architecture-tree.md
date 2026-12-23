# Architecture and dependency tree — antigravity account roster

## Selection and system boundary

Code scope: shared account ownership and account-scoped model-list behavior for `antigravity` and `relay-agy`.
Runtime entry points: `apps/proxy/src/main/cli.ts` (`account`, `models`, `serve`) and the HTTP routes listed by
`apps/proxy/src/adapters/inbound/http/route-handler.ts`. External systems: the operator's browser/Google OAuth and
`daily-cloudcode-pa.googleapis.com` are unchanged. Link behavioral definitions to the product tree
`2026-12-22-22-53-antigravity-account-roster-product-tree.md`; this document allocates modules and dependency edges only.

## Node allocation

| Exact node name | Parent | Kind | Responsibility | Absolute source path | Use case | Unit/E2E source scope |
|---|---|---|---|---|---|---|
| `accountOwner` | `core domain` | core | Map a provider id to the account store it owns | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/core/src/domain/accounts.ts` | `uc-shared-account` | `packages/core/src/domain/accounts.ts` |
| `AccountAdminService` | `proxy application` | application | List, use and remove accounts through the owner store | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/src/application/account-services.ts` | `uc-shared-account` | `apps/proxy/src/application/account-services.ts` |
| `LoginService` | `proxy application` | application | Store a new login under the owner store; reject providers without a login client | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/src/application/login-service.ts` | `uc-shared-account` | `apps/proxy/src/application/login-service.ts` |
| `AccountCommand` | `proxy inbound adapter` | inbound adapter | Parse `account list/use/remove` and print exact CLI lines | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/src/adapters/inbound/cli/commands/account-command.ts` | `uc-shared-account` | `apps/proxy/src/adapters/inbound/cli/commands/account-command.ts` |
| `AntigravityCatalog` | `provider-antigravity outbound adapter` | outbound adapter | Return the active account's Antigravity descriptors and refresh on account change | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-antigravity/src/adapters/outbound/antigravity-catalog.ts` | `uc-roster-refresh` | `packages/provider-antigravity/src/adapters/outbound/antigravity-catalog.ts` |
| `RelayAgyCatalog` | `provider-relay-agy outbound adapter` | outbound adapter | Return the active account's relay-agy descriptors and refresh on account change | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-relay-agy/src/adapters/outbound/relay-agy-catalog.ts` | `uc-roster-refresh` | `packages/provider-relay-agy/src/adapters/outbound/relay-agy-catalog.ts` |
| `CredentialStorePort` | `core outbound ports` | port | Read and atomically update the accounts file | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/core/src/ports/outbound/credentials.ts` | `uc-shared-account` | `packages/core/src/ports/outbound/credentials.ts` |
| `AccountAdminPort` | `core inbound ports` | port | CLI-facing account administration contract | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/core/src/ports/inbound/accounts.ts` | `uc-shared-account` | `packages/core/src/ports/inbound/accounts.ts` |
| `container.ts` | `proxy composition root` | composition root | Wire the account service, login service, catalogs and CLI commands | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/src/composition/container.ts` | `uc-shared-account`, `uc-roster-refresh` | `apps/proxy/src/composition/container.ts` |

The only changed production module is `accounts.ts` (adding `"relay-agy": "antigravity"` to `ACCOUNT_OWNER`). The
remaining rows are preserved modules that establish the dependency direction and the integration proof; no new
port, adapter, store, cache, or process is introduced.

## Allowed dependency edges

| Source node | Target node | Direction | Reason | Forbidden reverse edge |
|---|---|---|---|---|
| `AccountAdminService` | `accountOwner` | compile-time application → domain | Resolve the store owned by the requested provider | domain importing application |
| `AccountAdminService` | `CredentialStorePort` | compile-time application → port | Read/update the owner pool through the existing store port | port importing application |
| `LoginService` | `accountOwner` | compile-time application → domain | Store a fresh login under the owner | domain importing application |
| `AccountCommand` | `AccountAdminPort` | compile-time inbound adapter → inbound port | CLI calls only the inbound contract | inbound port importing CLI |
| `AntigravityCatalog` | `CredentialStorePort` | compile-time outbound adapter → outbound port | Read the active `antigravity` account before listing | port importing provider |
| `RelayAgyCatalog` | `CredentialStorePort` | compile-time outbound adapter → outbound port | Read the same shared `antigravity` pool and its active account | new relay-agy account store |
| `container.ts` | all wired nodes | composition-root wiring | The single composition root constructs and connects every production object | any domain/application node importing composition |

The new edge is only `AccountAdminService`/`LoginService` → `accountOwner` → `"relay-agy": "antigravity"`; it
preserves the layered import rules of `AGENTS.md` §2. No external dependency is added to the core.

## Required diagrams

**Architecture: accounts-proxy**

![2026-12-22-22-53-antigravity-account-roster-architecture-tree](2026-12-22-22-53-antigravity-account-roster-architecture-tree.drawio.svg)

## Dependency and allocation gates

- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`: `bun run test:arch` → exit 0; forbidden edges 0, unassigned changed modules 0.
- Source allocation: `git diff --name-only` must list only files allocated above or the test/doc paths in the plan; zero unassigned production files.
- Diagram gate: `box_check.py {file}.drawio` → `ok`; fresh SVG with one embedded content.

## Negative requirements

Reject core imports from adapters, adapter hierarchies beyond a port, a second account store for `relay-agy`,
reading another client's credential files, or writing a model list without the active account id. Test denied
access, unknown account ids, a malformed/absent model list, and inactive-account behavior through the assigned ports.

## Decision evidence

Inspected paths: `packages/core/src/domain/accounts.ts` (`accountOwner` currently maps only `opencode-go` to
`opencode`), `apps/proxy/src/application/account-services.ts`, `apps/proxy/src/application/login-service.ts`,
`packages/provider-relay-agy/src/adapters/outbound/relay-agy-catalog.ts` (already loads `antigravity`). Rejected
alternative: a new `relay-agy` account store or duplicate login flow (would split identity and violate the shared
account law). Measured 2026-12-23: the same epistelabs account returns 18 ids with the IDE User-Agent and 40 ids (including all
23 `agy models` ids) with the exact agy CLI User-Agent; the proxy sends that constant only on `fetchAvailableModels`.
The live result is verified in Step 8 by operator acceptance, not assumed here. Review decision is recorded in the plan
review table.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-architecture-tree.drawio` | architecture | Architecture: accounts-proxy | none | top |
