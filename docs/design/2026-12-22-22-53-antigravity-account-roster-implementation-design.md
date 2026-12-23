# Implementation design — antigravity account roster

## Code change design

### Change trigger

Request: make `antigravity` and `relay-agy` use and expose the same active Google account's full model roster, and
make the shared account administration commands work for both provider ids. Measured defects: `account list
relay-agy` reports `no relay-agy accounts` while `relay-agy` reads `providers.antigravity`; and after aligning the
active epistelabs account, `fetchAvailableModels` with the IDE User-Agent returns 18 models while the exact agy CLI
User-Agent returns 40 (including all 23 `agy models` ids). Current baseline: commit `b770f8e` (`git status` clean at
intake). Out of scope: replacing the pinned IDE client profile or its non-model-list User-Agent, reference-catalog
union, automatic account rotation, and credential import from other tools.

### Before and after

| Entry condition | Current observable result | Required result | Preserved invariant | Evidence/scenario |
|---|---|---|---|---|
| `account list relay-agy` with an active antigravity account | `no relay-agy accounts; run: bun run proxy login relay-agy` | Prints the antigravity accounts, active mark, label and needs-login marker exactly as `account list antigravity` | Shared store bytes and the proxy's own account file only | `apps/proxy/src/adapters/inbound/cli/commands/account-command.ts`; `uc-shared-account` |
| `account use relay-agy b@example` | Exits 1 `unknown_account` because no relay-agy pool exists | Writes only `activeId` in the antigravity pool (locked update) and prints `active relay-agy account: b@example` | Other stored accounts and token payloads unchanged; no blind save | `apps/proxy/src/application/account-services.ts`; `uc-shared-account` |
| `account remove relay-agy b@example` | Exits 1 `unknown_account` | Removes from the antigravity pool; active removal leaves no active account and prints the next command | Inactive accounts untouched; a removed active account does not auto-select another | `account-services.ts`; `uc-shared-account` negative |
| Active account changes from `a@example` to `b@example`, then catalogs list | Kept account id differs; each catalog fetches for the active account | Both catalogs fetch the new account's descriptors and return none from the old account | Cache keys `antigravity/model-catalog` and `relay-agy/model-catalog` stay separate; failed fetch keeps its own kept list | `antigravity-catalog.ts`, `relay-agy-catalog.ts`; `uc-roster-refresh` |
| `fetchAvailableModels` against upstream with the exact agy CLI User-Agent | IDE `USER_AGENT` request returns 18 models on the epistelabs account | Request carries `MODEL_LIST_USER_AGENT` (`antigravity/cli/1.6.3 (aidev_client; os_type=linux; arch=amd64; cl=1050865876; auth_method=consumer)`), body `{}`; both providers list the full upstream roster (40 at capture, including all 23 `agy models` ids) | `streamGenerateContent`, `loadCodeAssist`, `onboardUser`, `retrieveUserQuotaSummary` and `fetchUserInfo` keep the pinned IDE `USER_AGENT`; model-list cache rules M1–M6 unchanged | `constants.ts` `MODEL_LIST_USER_AGENT`, `AntigravityApiClient.fetchAvailableModels`; `uc-roster-refresh`; capture `2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` |
| `login relay-agy` | `provider_disabled` error, exit 1, measured stderr `error: relay-agy is disabled; enable it with acknowledgeTermsRisk: true in proxy.yaml` (no client) | Unchanged; adding the alias must not make login succeed | Login still requires a provider client; no new sign-in surface | `login-service.ts`; contract tests |
| No active antigravity account | auth required error naming `accounts-proxy login antigravity` | Unchanged for both providers | No automatic pick of inactive account | negative scenarios |

### Implementation boundary

Writable paths: `packages/core/src/domain/accounts.ts` (one map entry and its comment), tests in
`packages/core/tests/unit/account-roster.test.ts`, `apps/proxy/tests/component/account-roster.test.ts`,
`apps/proxy/tests/e2e/account-roster.test.ts`, `scripts/gate/granularity-report.ts` (register the new design
document), `packages/provider-antigravity/src/domain/constants.ts` (new `MODEL_LIST_USER_AGENT`),
`packages/provider-antigravity/src/adapters/outbound/antigravity-api-client.ts` (one request header),
`packages/provider-antigravity/tests/unit/client-profile.test.ts`,
`packages/provider-antigravity/tests/component/adapters.test.ts`, documentation files listed in the plan, and both
measured reference capture directories. Untouched paths: catalog mapping, login OAuth clients, account file format,
`ANTIGRAVITY_PROFILE` and `USER_AGENT`, request bodies and URLs, reference catalog, other providers. Exact
architecture nodes: `accountOwner` in `accounts.ts`; `MODEL_LIST_USER_AGENT` in `constants.ts`;
`AntigravityApiClient.fetchAvailableModels`; preserved callers `AccountAdminService`, `LoginService`, `AccountCommand`,
`AntigravityCatalog`, `RelayAgyCatalog`, `container.ts`. Contract/data change: CLI account commands accept
`relay-agy` as the provider argument because it maps to the antigravity store; the upstream `fetchAvailableModels`
request carries the measured CLI User-Agent; accounts.json bytes and schema unchanged. Composition-root change:
none.

Simplest algorithm: extend the existing `ACCOUNT_OWNER` map with `"relay-agy": "antigravity"`. For the roster,
declare one exported literal `MODEL_LIST_USER_AGENT` and pass it as the User-Agent option on the single
`fetchAvailableModels` call; the existing `call` helper accepts an explicit User-Agent argument (all other calls
pass `USER_AGENT`). No new abstraction, profile object, or request body change. Existing components cannot satisfy
the account command alias because `accountOwner` currently returns the provider itself for any id not explicitly
mapped, and cannot satisfy the roster because every call uses the IDE User-Agent.

Compatibility constraints: provider ids remain the same; existing accounts remain stored under `antigravity`; a
fresh `login antigravity` still upserts by email id and sets it active; `login relay-agy` remains rejected before
any store write; the IDE User-Agent remains on generation and all other upstream calls. Rollout order: code map and
UA constant/tests first, docs/capture next, operator refresh last. Recovery: revert the owned map/UA constant and
restore changed docs; the prior account remains in `accounts.json`, and `account use antigravity <old-id>` restores
the active choice. No irreversible data effect; a new login adds an account without deleting the old one.

### Test allocation

Unit: `packages/core/tests/unit/account-roster.test.ts` covers `accountOwner` for `relay-agy`, `opencode-go`, and an
unrelated provider, plus active-account selection; `packages/provider-antigravity/tests/unit/client-profile.test.ts`
asserts the exact `MODEL_LIST_USER_AGENT` value and unchanged IDE `USER_AGENT`. Component:
`apps/proxy/tests/component/account-roster.test.ts` covers `AccountAdminService` against a memory store for
list/use/remove via `relay-agy`, unknown ids, no active account, and catalog account-change fetches with fakes at
the antigravity ports; `packages/provider-antigravity/tests/component/adapters.test.ts` asserts
`fetchAvailableModels` sends the CLI User-Agent with body `{}`, while every other captured call keeps the IDE
User-Agent. Live: model-list header change is proven against the real account by the operator acceptance step
(Step 8); no automated live adapter test is added under the credential boundary. E2E:
`apps/proxy/tests/e2e/account-roster.test.ts` runs the real CLI/HTTP composition root with temp homes and replay
upstreams for positive and negative account-list/use/remove and active-account roster refresh, plus replay
observation of the User-Agent and expanded fixture roster and unchanged generation UA. E2E is written and run last;
existing unit/component/e2e suites remain green.

### Required diagrams

**Architecture: antigravity account roster implementation**

![2026-12-22-22-53-antigravity-account-roster-implementation-design](2026-12-22-22-53-antigravity-account-roster-implementation-design.drawio.svg)

**Sequence: shared account administration**

![2026-12-22-22-53-antigravity-account-roster-implementation-design-sequence-shared-account](2026-12-22-22-53-antigravity-account-roster-implementation-design-sequence-shared-account.drawio.svg)

**Sequence: active-account roster refresh**

![2026-12-22-22-53-antigravity-account-roster-implementation-design-sequence-roster-refresh](2026-12-22-22-53-antigravity-account-roster-implementation-design-sequence-roster-refresh.drawio.svg)

### Regression gates

- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/fix-antigravity-account-roster`: `bun run verify` → exit 0, `GATE: PASS`; baseline captured before changes.
- Affected tests: `bun test packages/core/tests/unit/account-roster.test.ts packages/provider-antigravity/tests/unit/client-profile.test.ts packages/provider-antigravity/tests/component/adapters.test.ts apps/proxy/tests/component/account-roster.test.ts apps/proxy/tests/e2e/account-roster.test.ts` → exit 0; failures 0.
- Contract/architecture/docs: `bun run test:arch`, `bun run lint:docs`, `bun scripts/gate/granularity-report.ts` → each exit 0.
- Coverage: `bun run coverage` and `bun run test:e2e`/`bun run coverage:merged` → exact 100% lines/branches for the new source paths and existing scope; unit-plus-component mutation score 100% with changed-file mutation first.
- Reference integrity: both capture checksum sidecars verify `OK` and both JSON files parse; old capture bytes unchanged.
- Diagram gate: all files in the Diagrams table fresh, embedded, `box_check.py` → `ok`.

### Negative requirements and handoff

Do not widen scope to fix unrelated failures or discard existing changes. Prove invalid provider, unknown account
id, missing active account, malformed model-list response, fetch failure, stale kept account, concurrent account
update, exact model-list User-Agent with unchanged body, and unchanged IDE User-Agent for all other calls leave the
defined state. Record evidence paths, review verdict, and the final Diagrams table.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design.drawio` | architecture | Architecture: antigravity account roster implementation | none | top |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design-sequence-shared-account.drawio` | sequence | Sequence: shared account administration | architecture | after change trigger |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design-sequence-roster-refresh.drawio` | sequence | Sequence: active-account roster refresh | architecture | after change trigger |
