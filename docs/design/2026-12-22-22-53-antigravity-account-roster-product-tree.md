# Product capability tree — antigravity account roster

## Selection and boundaries

Feature scope: the operator manages one shared Google account for `antigravity` and `relay-agy`, switches the
proxy's active account, and observes the same account-scoped model roster through both providers after a refresh.
The measured defect is account-scoped: the proxy account's upstream answer has 18 models while the `agy` account's
answer has 23 models; User-Agent/profile changes did not change the proxy account's answer. The client profile stays
pinned at the measured 2.5.5 capture and is not changed by this feature. The reference catalog is not used as an
availability list.

Actors: the operator (a person using the CLI and browser sign-in). Evidence: root-cause analysis
`2026-12-22-22-53-antigravity-account-roster-root-cause.md`, measurement capture
`docs/reference/2026-12-22-22-53-antigravity-account-roster-measurement.json`, and the existing account commands in
`apps/proxy/src/adapters/inbound/cli/commands/account-command.ts`.

### Exclusion register

| Excluded capability | Reason | Evidence | Reviewer |
|---|---|---|---|
| Automatic account rotation or selecting an account from a quota error | Explicit project law; the operator chooses the active account | `docs/reference/2026-10-17-19-26-proxy-api.md` §10 account rules | main |
| Reading `agy`, Antigravity CLI, or other tools' credential files | Own-data law; the proxy reads only its own accounts file | `AGENTS.md` §4 Own data | main |
| Changing the pinned Antigravity 2.5.5 client profile | No measured roster effect; the profile is an evidence-backed snapshot and this scope keeps it pinned | root-cause analysis hypothesis ledger | main |
| Building the provider model list from `models.opencode.ai` | The reference catalog is metadata, not account availability | `docs/reference/2026-10-16-01-38-model-catalog-rules.md` M1–M4 | main |
| Adding a new login method for `relay-agy` | `relay-agy` has no client of its own; it reuses the `antigravity` account | providers reference `relay-agy` row | main |

## Capability ownership

| Capability name | Parent capability | Actor and goal | Observable success | Failure and recovery | Scenario source |
|---|---|---|---|---|---|
| `manage shared Google account` | `antigravity account roster` | Operator lists, selects and removes the Google account once for both providers | `account list relay-agy` shows the `antigravity` accounts; `account use relay-agy <id>` changes the shared active account; `account remove relay-agy <id>` changes the shared store | Unknown id exits 1 with `unknown_account`; no active account is picked automatically; operator runs `account use` or `login antigravity` | `docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios.md` `uc-shared-account` |
| `observe active account roster` | `antigravity account roster` | Operator switches the active account and reads both provider catalogs | After an account switch, `GET /proxy/v1/models?provider=antigravity` and `?provider=relay-agy` answer the new account's roster; no stale roster from the previous account remains | No active account answers 401 `provider_auth_required`; a failed fetch keeps the kept list according to model-list rules | `docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios.md` `uc-roster-refresh` |
| `align account with client` | `antigravity account roster` | Operator signs the proxy in with the account that sees the expected roster and refreshes | Both `antigravity` and `relay-agy` list all 23 measured model ids after `login antigravity` and `models --refresh` | A different account keeps its own roster; operator verifies `account list antigravity`, signs in with the intended account, and refreshes; the prior account stays stored and can be reselected | `docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios.md` `uc-account-align` |

## Acceptance boundary

Entry condition: a stored `antigravity` account exists and the operator wants `antigravity` and `relay-agy` to use the
same Google account. Terminal result: the active shared account's model list is reported for both providers, and
the CLI account commands behave identically for `antigravity` and `relay-agy`.

Changed behavior: `account list`, `account use` and `account remove` treat `relay-agy` as an alias of the
`antigravity` account store. Preserved behavior: account storage bytes, login flow, model-list cache keys, upstream
requests, provider formats, client profile, and all unrelated providers. Evidence proving preservation: architecture
dependencies, unchanged accounts-file format, and the existing four-tier suites.

## Required diagrams

**Product tree: antigravity account roster**

![2026-12-22-22-53-antigravity-account-roster-product-tree](2026-12-22-22-53-antigravity-account-roster-product-tree.drawio.svg)

**Sequence: shared account administration**

![2026-12-22-22-53-antigravity-account-roster-product-tree-sequence-shared-account](2026-12-22-22-53-antigravity-account-roster-product-tree-sequence-shared-account.drawio.svg)

**Sequence: active-account roster refresh**

![2026-12-22-22-53-antigravity-account-roster-product-tree-sequence-roster-refresh](2026-12-22-22-53-antigravity-account-roster-product-tree-sequence-roster-refresh.drawio.svg)

## Binary validation gates

- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`: `bun test apps/proxy/tests/unit/cli-commands.test.ts packages/core/tests/unit/domain.test.ts` → exit 0; existing account command and domain tests pass.
- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`: `bun scripts/gate/granularity-report.ts` → exit 0; 0 missing feature/use-case/tier/polarity rows after the scenario document is registered.
- Diagram gate: each listed source has a fresh `.drawio.svg` with one embedded `content=` and `box_check.py {file}.drawio` prints `ok`.

## Negative requirements

No capability may be silently removed, granted to an unauthorized actor, or declared complete from a module existing.
`account list relay-agy` must never fabricate a separate account store; `account use` must never switch on a failed
lookup; account removal must never delete a login owned by another provider; a missing account must remain a visible
authentication error.

## Evidence and review

Selected template source: `/Users/mavasbel/.config/opencode/skills/coding-foundation/assets/templates/designs/documents/foundation/product-tree.md`.
Destination: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree.md`.
Review decision: pending Plannotator round on the plan and this document; the approval is recorded in the plan's
review table.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree.drawio` | product tree | Product tree: antigravity account roster | none | top |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree-sequence-shared-account.drawio` | sequence | Sequence: shared account administration | product tree | after capability ownership |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree-sequence-roster-refresh.drawio` | sequence | Sequence: active-account roster refresh | product tree | after capability ownership |
