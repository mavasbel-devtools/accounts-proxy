# Quality design — antigravity account roster

## Quality-attribute scenarios

### Concern selection

Stakeholder: operator maintaining one Google account for two providers. Business consequence: a hidden account
roster causes missing models for the active account. Baseline measured 2026-12-22: proxy active account 18 ids,
`agy` account 23 ids; measured 2026-12-23 after account alignment: same active account returns 18 ids with the IDE
User-Agent and 40 ids with the exact agy CLI User-Agent (including all 23 `agy` ids). Risk priority: high for account identity, low for latency; excluded quality concerns:
throughput, UI aesthetics, security boundary changes.

### Six-part scenario

| Source of stimulus | Stimulus | Environment | Affected artifact | Required response | Response measure |
|---|---|---|---|---|---|
| Operator | Runs `account list/use/remove relay-agy` | Normal local CLI, temp home | `AccountAdminService`, `accountOwner` | Same antigravity account rows; locked update only | exact stdout/exit in ≤1 s; store diff only activeId/removed id |
| Operator/CLI | Active account changes from a to b | Normal daemon / next model read | `AntigravityCatalog`, `RelayAgyCatalog` | Both fetch b roster, no a descriptors remain | 1 fetch per provider; old descriptor ids 0; response source live/cache as rules |
| Operator | Signs proxy into the target account and refreshes after the model-list User-Agent fix | Live local daemon, operator sign-in | provider catalogs / HTTP models | Both list the account's upstream roster | target `agy models` ids 0 missing; count equals measured capture (40 at capture time) or recorded new upstream list |
| Upstream | `fetchAvailableModels` returns 500 or malformed body | Degraded upstream | catalog fetch path | Kept list stays; no stale-account leak; retry works | state rule M1–M6; old-account ids 0; next valid fetch succeeds |
| Upstream | `fetchAvailableModels` checks request User-Agent | Normal upstream | `AntigravityApiClient.fetchAvailableModels` | Sends exact `MODEL_LIST_USER_AGENT`; other calls keep IDE UA | exact header match; body `{}`; 40-id roster / target ids present; generation UA unchanged |
| Operator | Requests provider after active account removed | Normal CLI | catalog/account service | 401/auth error naming login; no auto-pick | inactive account selected 0 |

Workload: single local operator, one model-list fetch per provider; measurement point: CLI stdout/exit, accounts
file read, HTTP response JSON; clock: system/fixed in tests; samples: unit/component/e2e deterministic fixtures.
Conflict ranking: account correctness and no stale roster win over latency; existing model-list retention rules win
over immediate failure.

### Design consequence

Mapping `relay-agy` to the antigravity store removes the split administration with one domain entry; existing
catalog account-id check remains the stale-roster protection; one measured User-Agent constant on the single
model-list call satisfies the upstream gate. Instruments: CLI/store/HTTP assertions, both `measurement.json` captures,
model-list header and roster tests. Simpler mechanisms (a second account store, copying accounts) were
rejected because they split identity and violate shared account/own-data laws.

### Required diagrams

**Context: antigravity account roster**

![2026-12-22-22-53-antigravity-account-roster-quality-design](2026-12-22-22-53-antigravity-account-roster-quality-design.drawio.svg)

**Sequence: account roster switch under catalog refresh**

![2026-12-22-22-53-antigravity-account-roster-quality-design-sequence-account-switch](2026-12-22-22-53-antigravity-account-roster-quality-design-sequence-account-switch.drawio.svg)

### Measurement gates

- `bun test packages/core/tests/unit/account-roster.test.ts apps/proxy/tests/component/account-roster.test.ts apps/proxy/tests/e2e/account-roster.test.ts` → exit 0; every scenario row asserted; stale-old-account ids 0.
- `bun run verify` → exit 0/GATE PASS; no new failures vs baseline.
- Operator Step 8 gate → exact target ids recorded; elapsed time not a correctness threshold (no guessed latency limit).
- Diagram gate: fresh embeds, `box_check.py` → `ok`.

### Negative requirements

Measure denied access (no active account), dependency failure (500), malformed response, boundary (empty roster),
and cancellation where supported. No favorable average hides a stale roster; raw evidence, unknowns, review verdict,
and Diagrams table retained.

---

## Test strategy and tier boundaries

### Strategy trigger and risk

Authorities: product tree, architecture tree, scenarios, tier tests, mutation cases. Critical risks: account
split between providers; stale roster after switch; wrong model-list User-Agent; accidentally changing the IDE
User-Agent on other calls; accidental credential copy/rotation; reference catalog distraction. Baseline: whole gate on `b770f8e` captured by the plan baseline step. Excluded: live profile
capture, UI tests, other provider adapters. Missing tooling is blocked work, not an exemption.

### Four-tier allocation

| Tier and directory | Unit of proof | Dependency rule | Required negative coverage | Execution order |
|---|---|---|---|---|
| unit: `packages/core/tests/unit`; `packages/provider-antigravity/tests/unit` | `accountOwner`/`activeAccount` branches; exact model-list/IDE User-Agent constants | in process, no I/O | unknown/missing active account; mutated constant | with feature |
| component: `apps/proxy/tests/component`; `packages/provider-antigravity/tests/component` | account admin service + catalog switching; model-list header and other-call IDE UA | fakes at ports | unknown id, no account, malformed list, 429/500 | with feature |
| live: `apps/proxy/tests/live` and existing live suites | existing adapter dependency use cases; model-list header proven by explicit operator acceptance instead of a new credential-bearing test | real dependency only where authorized | existing live negative rules; Step 8 operator proof | with feature; operator step last |
| E2E: `apps/proxy/tests/e2e` | real CLI/daemon composition root, temp home, replay upstreams | real composition root; replay external boundary | unknown id, no active, upstream failure, malformed response | written/run last |

### Fixtures and isolation

Synthetic accounts and fixed clocks; memory fakes at existing ports; replay upstream start/stop; temp homes through
`tests/support/temporary.ts`; no real account or secret in unit/component/e2e. Unavailable live sign-in is reported
by Step 8 as blocked, never skipped as pass.

### Test oracles and assertions

Oracles: contract lines, independent account pool fixtures, both measured roster captures, exact User-Agent values,
model-list rule M1–M6. Assert exact stdout/exit, activeId, model ids, fetch count, request headers, and absence of
old ids. Negative control: a stale-list fixture
must fail the new test if returned.

### Coverage and mutation authority

Architecture assigns `packages/core/src/domain/accounts.ts`, `apps/proxy/src/application/account-services.ts`,
`apps/proxy/src/adapters/inbound/cli/commands/account-command.ts`, `packages/provider-antigravity/src/domain/constants.ts`,
`packages/provider-antigravity/src/adapters/outbound/antigravity-api-client.ts`, and the two catalog adapters to the
E2E/unit scope where exercised; every source file including never-loaded counts 0%. E2E lines and branches 100%, unit coverage
reported; unit+component mutation 100%; granularity generated from scenario tags. E2E has no mutation gate.

### Required diagrams

**Architecture: antigravity account roster tests**

![2026-12-22-22-53-antigravity-account-roster-quality-design-architecture-tests](2026-12-22-22-53-antigravity-account-roster-quality-design-architecture-tests.drawio.svg)

**Flowchart: test and final gate order**

![2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-test-order](2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-test-order.drawio.svg)

### Bound test commands

- Unit: `bun test packages/core/tests/unit/account-roster.test.ts packages/provider-antigravity/tests/unit/client-profile.test.ts`; component: `bun test apps/proxy/tests/component/account-roster.test.ts packages/provider-antigravity/tests/component/adapters.test.ts`; e2e: `bun test apps/proxy/tests/e2e/account-roster.test.ts`; live: existing `bun run test:live` (not part of verify; Step 8 operator acceptance separate) → each exit 0, skipped required 0.
- Whole: `bun run verify` → exit 0; `bun run coverage`, `bun run test:e2e`, `bun run coverage:merged` → 100%; `bun scripts/gate/granularity-report.ts` → exit 0.
- Formatter/static: `bun run typecheck`, `bun run test:arch`, `bun run lint:docs` → exit 0.

### Negative requirements

Invalid input, missing access, malformed response, dependency failure, boundary, cancellation where relevant; no fake
in live/E2E, no green from empty suite; retain evidence and final Diagrams table.

---

## Scenario-to-test traceability matrix

### Matrix selection and authoritative sets

Sources: product-tree capability rows, scenario identity index in `2026-12-22-22-53-antigravity-account-roster-scenarios.md`,
architecture tree allocation, tier test files, scenario tags in unit/component/e2e tests. Enumerated features:
`account-roster`; use cases: `uc-shared-account`, `uc-roster-refresh` (plus operator `uc-account-align` recorded as
non-automated acceptance). Current test count will be reported by `bun scripts/gate/granularity-report.ts`; no
scenario is excluded because a test is missing.

### Coverage obligations

| Capability/use case | Scenario tag/name | Positive/negative | Required tiers | Suite/test path | Gate/result evidence |
|---|---|---|---|---|---|
| shared account admin | `feature=account-roster use-case=uc-shared-account` | positive | unit/component/e2e | `packages/core/tests/unit/account-roster.test.ts`, `packages/provider-antigravity/tests/unit/client-profile.test.ts`, `packages/provider-antigravity/tests/component/adapters.test.ts`, `apps/proxy/tests/component/account-roster.test.ts`, `apps/proxy/tests/e2e/account-roster.test.ts` | granularity report row yes/yes |
| shared account admin | same | negative | unit/component/e2e | same files (component positive+negative same file) | granularity report |
| roster refresh | `feature=account-roster use-case=uc-roster-refresh` | positive | unit/component/e2e | same files; UA header and expanded roster assertions | granularity report |
| roster refresh | same | negative | unit/component/e2e | same files | granularity report |
| account alignment | operator acceptance in Step 8 | positive | operator gate (not tagged tier) | plan Step 8 commands; both `measurement.json` captures | operator evidence path; no test tag |

### Reconciliation rules

Scenario identities are unique per feature/use-case; renamed/deleted tags fail the generated check; orphan tags
unknown feature/use-case fail; source inventory is architecture file list, not executed files; missing test yields
missing row in granularity report. Coverage gaps are recorded in the plan and fail until tests exist.

### Required diagrams

**Flowchart: scenario to test traceability**

![2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-traceability](2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-traceability.drawio.svg)

### Matrix integrity gate

`cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && bun scripts/gate/granularity-report.ts` → exit 0,
`GRANULARITY: PASS`, missing/duplicate/orphan mappings 0. Negative check: remove a scenario tag fixture in a copy or
test fixture and verify the validator reports missing (record in build evidence).

### Negative requirements

No green matrix from executed files only, collapsed families, stale identities, or unchecked manual labels; retain
source counts, discrepancies, unknown verifiers, review result, and Diagrams table.

---

## End-to-end use-case proof

### E2E trigger and journey

Actor: operator/CLI. Capability: shared account administration + active-account roster refresh. Runtime entry:
`apps/proxy/src/main/cli.ts` plus daemon HTTP `GET /proxy/v1/models` / `POST /proxy/v1/models/refresh`. Success:
relay-agy commands use antigravity store; after account switch both provider lists show new account roster.
Out of scope: real Google sign-in (operator Step 8), real upstream network in e2e (replay server).

### Environment contract

Real composition root: CLI/daemon built from source; dependencies: temp-home accounts file, replay upstream server
`tests/support/e2e/upstreams.ts`; synthetic account ids a/b/missing; fixed clock; readiness probe by CLI exit/daemon
health; teardown removes owned temp home. No port fake in e2e path.

### Journey script

| Step | Actor action/input | Expected external response | Durable effect | Evidence capture |
|---|---|---|---|---|
| 1 | `account list relay-agy` | same rows as antigravity | none | e2e stdout fixture |
| 2 | `account use relay-agy b@example` | `active relay-agy account: b@example\n`, exit 0 | temp accounts activeId b | temp accounts JSON |
| 3 | refresh both provider lists | both fetch b roster; descriptors have b ids | kept cache entries per provider | HTTP JSON/body |
| 4 | `account remove relay-agy b@example` | documented no-active/remaining message | b removed, prior account preserved | temp accounts JSON |
| 5 | negative unknown id/no active | exit 1/401 or provider_auth_required | no auto-pick, active unchanged | e2e log |

Deadline: existing CLI/e2e test timeouts; terminal assertions exact stdout/ids; cleanup runs even on failed assertion.

### Required diagrams

**Sequence: account alignment and model list proof**

![2026-12-22-22-53-antigravity-account-roster-quality-design-sequence-e2e-account](2026-12-22-22-53-antigravity-account-roster-quality-design-sequence-e2e-account.drawio.svg)

**Context: account alignment evidence**

![2026-12-22-22-53-antigravity-account-roster-quality-design-context-e2e](2026-12-22-22-53-antigravity-account-roster-quality-design-context-e2e.drawio.svg)

### Independent E2E gates

- `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && bun test apps/proxy/tests/e2e/account-roster.test.ts` → exit 0; positive/negative assertions pass, temp homes absent.
- `bun run test:e2e` and `bun run coverage:merged` → exit 0; E2E-only lines 100% and branches 100% over assigned scope including never-loaded files; no tier merge. E2E has no mutation gate.
- `bun run lint:docs` / `bun run typecheck` → exit 0; teardown proof `test ! -e <temp-home>` → 0.

### Negative requirements

No passing from mocked integration, swallowed timeout, unconditional retry, leaked test resources, or another tier's
coverage. Failed journey preserves diagnostics without secrets. Retain run evidence, unverified live H4, review
verdict, and final Diagrams table.

---

## Mutation adequacy design

### Mutation trigger and scope

Changed production files during build and whole assigned source inventory at final gate; killing suites unit +
component together; tool `scripts/gate/mutation.ts` verified in package scripts; baseline original tests pass;
operators from project runner; exclusions only with inline semantic proof. Unloaded files count as no coverage.

### Run separation and score

Score = (killed + timeout) ÷ (killed + timeout + survived + no coverage), require 100% with unit+component suites;
E2E no mutation gate; empty denominator fails. Build mutates changed files; final gate mutates whole assigned scope.

### Mutant disposition

| File:line/operator | Tier | Observed category | Missing assertion or equivalent proof | Corrective test/marker | Rerun evidence |
|---|---|---|---|---|---|
| `accounts.ts` map entry/or operator | unit | predicted survivor | alias assertion missing | `account-roster.test.ts` exact `relay-agy` value | changed-file mutation report |
| `constants.ts` CLI User-Agent literal | unit/component | predicted survivor | exact string or header assertion missing | `client-profile.test.ts` exact value; `adapters.test.ts` exact request header | changed-file mutation report |
| `fetchAvailableModels` header selection | component/e2e | predicted survivor | wrong UA not observed by replay/transport | `adapters.test.ts` header assertion; e2e replay request observation | changed-file mutation report |
| fallback return/operator | unit | predicted survivor | identity fallback assertion | unit test for `claude`/`antigravity` | changed-file mutation report |
| `activeAccount` activeId guard/operator | unit | predicted survivor | active id mismatch assertion | unit + component tests | changed-file mutation report |
| `account-services.ts` provider owner call/operator | component/e2e | predicted survivor | owner store assertion | component/e2e test | changed-file mutation report |

Actual report ids replace predicted rows during build; every survivor gets a killing test or inline proof.

### Required diagrams

**Flowchart: mutation adjudication**

![2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-mutation](2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-mutation.drawio.svg)

**Architecture: mutation scope**

![2026-12-22-22-53-antigravity-account-roster-quality-design-architecture-mutation](2026-12-22-22-53-antigravity-account-roster-quality-design-architecture-mutation.drawio.svg)

### Adequacy gates

- `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && bun test packages/core/tests/unit/account-roster.test.ts apps/proxy/tests/component/account-roster.test.ts` → exit 0 original tests.
- `bun scripts/gate/mutation.ts` changed/whole scope (exact flags verified against runner help) → exit 0, score 100%, survived 0, no-coverage 0, tool errors 0.
- `bun run verify` → exit 0; any report fixture with a survivor/no-coverage causes nonzero; source digest unchanged and cleanup proved.

### Negative requirements

Reject merged tier scores, broad ignores, removed source, empty suites, nondeterministic timeout inflation, silent
crash. Test report gate with survivor/no-coverage fixture. Retain raw reports, unresolved verifiers, review verdict,
and final Diagrams table.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.drawio` | context | Context: antigravity account roster | none | top |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-sequence-account-switch.drawio` | sequence | Sequence: account roster switch under catalog refresh | context | quality scenarios |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-architecture-tests.drawio` | architecture | Architecture: antigravity account roster tests | none | test strategy |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-test-order.drawio` | flowchart | Flowchart: test and final gate order | architecture tests | test strategy |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-traceability.drawio` | flowchart | Flowchart: scenario to test traceability | none | traceability |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-sequence-e2e-account.drawio` | sequence | Sequence: account alignment and model list proof | none | e2e proof |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-context-e2e.drawio` | context | Context: account alignment evidence | e2e sequence | e2e proof |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-mutation.drawio` | flowchart | Flowchart: mutation adjudication | none | mutation adequacy |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-architecture-mutation.drawio` | architecture | Architecture: mutation scope | none | mutation adequacy |
