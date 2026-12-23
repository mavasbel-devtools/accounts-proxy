# Contract test cases — antigravity account roster

## Selection trigger

Select because separately released consumers (the CLI and operator scripts) exchange account-command behavior with
the proxy's account services through the existing CLI boundary. Consumer version: current `account` help in
`apps/proxy/src/adapters/inbound/cli/commands/account-command.ts`. Provider version: current `AccountAdminService`
and `accountOwner` contract. Contract authority: `2026-12-22-22-53-antigravity-account-roster-cli-contract.md`.
Owner of both sides: project maintainer. Transport: CLI stdout/stderr/exit and the locked accounts file.

## Consumer/provider compatibility ledger

| Provider candidate | Consumer expectation | Verification result required | Release decision |
|---|---|---|---|
| `relay-agy` mapped to `antigravity` in `accountOwner` | `account list relay-agy` shows the antigravity accounts with the same marks/labels | e2e CLI fixture parses and renders identical rows to `account list antigravity` | Compatible |
| `relay-agy` mapped for `use` | `account use relay-agy <id>` writes `active relay-agy account: <id>` and antigravity `activeId` | contract test observes stdout, exit 0, and the antigravity store active id | Compatible |
| `relay-agy` mapped for `remove` | removing inactive/active account follows existing active-removal message policy | contract test observes stdout, exit 0, store accounts remaining and no auto-selection | Compatible |
| Unsupported provider login | `login relay-agy` remains a provider_disabled error, no account write | negative e2e checks exit nonzero, error message and unchanged accounts file | Block login change |
| Unknown account id | exits 1 with `error: no relay-agy account "<id>"` (`unknown_account`); active account unchanged | negative e2e checks exact exit and unchanged pool | Compatible |
| Old `antigravity` commands | output, exit and store effects unchanged | existing CLI suites still pass; fixture bytes equal | Compatible |

## Required data, fixtures and oracles

Use the existing temporary-home e2e helper from `apps/proxy/tests/e2e/cli.test.ts`/`sessions.test.ts`, synthetic
account ids `a@example`, `b@example`, `missing@example`, and a fixture accounts pool. Assert exact stdout lines,
stderr presence, exit code and independently read `accounts.json` active id/account ids. Do not use the production
CLI output to generate expectations; expected lines come from the contract table above.

## Isolation and cleanup

Each case gets a fresh temporary home under the approved test temp root and never reads or writes the operator's
`.cache/accounts.json`. Teardown uses `tests/support/temporary.ts#removeTemporary` and verifies the owned home path
is absent. Do not publish test credentials.

## Required diagrams

**Sequence: relay-agy account compatibility**

![2026-12-22-22-53-antigravity-account-roster-contract-tests](2026-12-22-22-53-antigravity-account-roster-contract-tests.drawio.svg)

## Project-command bindings and binary gates

- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`: `bun test apps/proxy/tests/e2e/account-roster.test.ts apps/proxy/tests/e2e/cli-errors.test.ts` → exit 0; incompatible fixtures detected 0; no unsupported pair silently accepted.
- Consumer expectation source: `docs/reference/2026-10-17-19-26-proxy-api.md` account-command table; provider source `apps/proxy/src/application/account-services.ts`.
- Cleanup check: each e2e teardown verifies `test ! -e <temp-home>` → exit 0.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-contract-tests.drawio` | sequence | Sequence: relay-agy account compatibility | none | top |
