# Scenario specification — antigravity account roster

## Scenario identity index

### Feature `account-roster`

#### uc-shared-account

The shared Google account is administered once for `antigravity` and `relay-agy`.

#### uc-roster-refresh

The active shared account and the measured agy CLI model-list User-Agent determine the model roster returned by
both `antigravity` and `relay-agy`, including after an account switch.

#### uc-account-align

The operator aligns the proxy with the Google account that exposes the full roster and refreshes both providers
after the model-list User-Agent fix.

Dependencies per use case: `uc-shared-account` → none; `uc-roster-refresh` → none.

## Feature

Feature `account-roster`: an operator can manage the one Google account used by `antigravity` and `relay-agy`, and
both providers report the active account's model roster.

### Selection trigger

Selected for a changed user capability: shared account administration and account-scoped roster refresh. Source
rules: products above, root-cause analysis `2026-12-22-22-53-antigravity-account-roster-root-cause.md`, and the
existing providers reference (`docs/reference/2026-10-17-19-26-providers.md` antigravity/relay-agy rows).

### Feature narrative and rules

| Rule | Observable promise | Source to bind |
|---|---|---|
| Shared account ownership | `account list/use/remove relay-agy` reads and changes the `antigravity` account store, never a second store | `packages/core/src/domain/accounts.ts` `accountOwner`, `apps/proxy/src/application/account-services.ts` |
| Explicit active account | Requests use only the active account; the proxy never switches by itself | `docs/reference/2026-10-17-19-26-proxy-api.md` account command rules |
| Account-scoped roster | Both provider catalogs fetch `fetchAvailableModels` for the active account and refetch when the kept list belongs to another account | `antigravity-catalog.ts`, `relay-agy-catalog.ts` |
| Measured model-list User-Agent | Both providers' model-list fetch carries `MODEL_LIST_USER_AGENT` (exact agy CLI UA), body `{}`; every non-model-list call keeps the IDE `USER_AGENT` | `packages/provider-antigravity/src/domain/constants.ts`; `AntigravityApiClient.fetchAvailableModels`; capture `2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` |
| Operator alignment | Signing in with another account replaces the active choice; refreshing reads the active account's list for both providers after the UA fix | login-service and `POST /proxy/v1/models/refresh` rules |

The capability's outcome is one active Google account with one visible roster for both providers. Its invariant is
that switching the active account never exposes the previous account's cached roster to a request and never deletes
the other stored account.

### Acceptance examples

```gherkin
Feature: antigravity account roster

  Scenario: relay-agy lists the antigravity account
    Given the antigravity store has account "m***@outlook.com" active
    When an operator runs account list relay-agy
    Then the output marks "m***@outlook.com" active with a leading asterisk
    And no second relay-agy store is created

  Scenario: account use through relay-agy changes the shared active account
    Given the antigravity store has accounts "a@example" and "b@example" with "a@example" active
    When an operator runs account use relay-agy b@example
    Then the antigravity store has activeId "b@example"
    And account list antigravity marks "b@example" active

  Scenario: unknown account through relay-agy is refused
    Given the antigravity store has only "a@example"
    When an operator runs account use relay-agy missing@example
    Then the command exits 1 with an unknown account error naming relay-agy
    And the active account remains "a@example"

  Scenario: active-account switch refreshes both provider lists
    Given antigravity and relay-agy kept a roster fetched for account "a@example"
    And the antigravity store has activeId "b@example"
    When both provider catalogs list their models
    Then each fetches the roster for "b@example"
    And no model descriptor from "a@example" is returned

  Scenario: model-list fetch uses the measured agy CLI User-Agent
    Given the active shared account is available
    And the replay upstream returns the expanded roster only to the exact agy CLI User-Agent
    When antigravity and relay-agy list their models
    Then each fetchAvailableModels request carries MODEL_LIST_USER_AGENT with body {}
    And both lists include gemini-4-neon-low, gemini-helium-high and gemini-pro-orchestrator
    And a generation request keeps the IDE USER_AGENT

  Scenario: malformed or failed roster fetch keeps the defined state
    Given the active shared account has a kept roster
    When fetchAvailableModels returns 500 or a malformed body
    Then the kept list remains without leaking another account's roster
    And the next valid fetch succeeds

  Scenario: no active account is an authentication error
    Given the antigravity store has accounts but no activeId
    When relay-agy lists its models
    Then the provider is unavailable with provider_auth_required
    And no inactive account is selected
```

### Required data, fixtures and oracles

Use in-memory account pools with synthetic ids `a@example`, `b@example`, `missing@example`, fixed clocks, and
separately authored model-list fixtures with two distinct rosters plus an expanded roster containing the measured
target ids (`gemini-4-neon-low`, `gemini-helium-high`, `gemini-pro-orchestrator`). The oracle for account switching
is the stored `activeId` in the accounts pool plus the exact provider model ids; the oracle for the CLI is the exact
stdout line and exit code from the account-command contract; the oracle for the User-Agent gate is the exact
`MODEL_LIST_USER_AGENT` header observed by the replay upstream and the independent target-id fixture from the
capture. Add invalid provider, missing account, malformed model list, fetch failure, and stale-account cases where
this capability exposes them.

### Isolation and cleanup

Each scenario uses a fresh memory store and fresh port fakes; no real account store or network is touched in unit,
component, or hermetic e2e tests. Operator alignment uses the live accounts file only after the operator signs in;
the prior account remains stored and `account use antigravity <old-id>` reverses the active choice.

### Required diagrams

**Sequence: shared account administration**

![2026-12-22-22-53-antigravity-account-roster-scenarios-sequence-shared-account](2026-12-22-22-53-antigravity-account-roster-scenarios-sequence-shared-account.drawio.svg)

**Sequence: active-account roster refresh**

![2026-12-22-22-53-antigravity-account-roster-scenarios-sequence-roster-refresh](2026-12-22-22-53-antigravity-account-roster-scenarios-sequence-roster-refresh.drawio.svg)

### Project-command bindings and binary gates

- Acceptance execution: `bun test packages/core/tests/unit/account-roster.test.ts packages/provider-antigravity/tests/unit/client-profile.test.ts packages/provider-antigravity/tests/component/adapters.test.ts apps/proxy/tests/component/account-roster.test.ts apps/proxy/tests/e2e/account-roster.test.ts` in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` (or worktree) → exit 0; failed scenarios 0.
- Capture oracle checksum: `shasum -a 256 -c docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json.sha256` → `OK`.
- Scenario granularity: `bun scripts/gate/granularity-report.ts` in the same directory → exit 0; missing cases/negatives/tier mappings 0.
- Cleanup: each test uses in-memory stores or approved temporary homes; `test ! -e <owned temp home>` → exit 0 after teardown.

## Negative requirements

No test may infer expected model ids from the production mapping; expected ids come from the independent fixture
and the measured roster captures. A skipped live or e2e scenario is a blocker, not a pass. Do not print credentials
in any scenario or evidence; assert the exact CLI and IDE User-Agent values independently.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios-sequence-shared-account.drawio` | sequence | Sequence: shared account administration | none | top of scenario document |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios-sequence-roster-refresh.drawio` | sequence | Sequence: active-account roster refresh | shared account | after examples |
