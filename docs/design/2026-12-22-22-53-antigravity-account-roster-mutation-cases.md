# Mutation-killing cases — antigravity account roster

## Selection trigger and scope

Changed production scope: `packages/core/src/domain/accounts.ts` (`ACCOUNT_OWNER` map and `accountOwner` behavior),
`packages/provider-antigravity/src/domain/constants.ts` (`MODEL_LIST_USER_AGENT`), and
`packages/provider-antigravity/src/adapters/outbound/antigravity-api-client.ts` (`fetchAvailableModels` header
selection), plus any new test/fixture source; unchanged catalog files remain in full final-gate mutation scope according to the
architecture tree. Killing suites: unit and component tiers together. Tool: `scripts/gate/mutation.ts` (project
runner) on changed files during build; final gate on the whole assigned scope. Reports: plan scratch `mutation/`
directory; source inventory from architecture tree. Example rows below are expected survivors to kill before the run;
the actual report replaces them with measured ids.

## Mutation investigation ledger

| Original behavior | Mutated behavior | Minimal discriminating input | Required oracle | Classification |
|---|---|---|---|---|
| `relay-agy` maps to `antigravity` | alias removed / returns `relay-agy` | `accountOwner("relay-agy")` | equals `"antigravity"` | Removed-map-entry survivor; kill with unit test |
| existing `opencode-go → opencode` mapping | existing alias removed | `accountOwner("opencode-go")` | equals `"opencode"` | Regression guard; existing unit test |
| unlisted provider maps to itself | fallback returns fixed provider | `accountOwner("claude")` | equals `"claude"` | Changed fallback survivor; kill with unit test |
| `activeAccount` respects `activeId` | ignores activeId and picks first | pool `{a,b, activeId:b}` | returns b | Removed guard survivor; component/unit test |
| `activeAccount` missing active returns undefined | picks inactive account | pool `{a, activeId:'missing'}` | undefined; no fetch | Negative test |
| `account use` updates only owner pool | updates wrong pool/provider id | `useAccount(pool, "relay-agy", "b")` | antigravity store activeId b | Component/e2e test |
| remove active leaves no active | auto-selects another account | remove active from `{a,b}` | activeId undefined, b remains | Negative test |
| catalog refetch on kept account mismatch | returns old kept list | kept account a, active b | fetch called, descriptors b, no a descriptors | Component/e2e test |
| `MODEL_LIST_USER_AGENT` exact measured string | one character changed / IDE string substituted | constant read and request header | exact CLI string observed in unit and component | Unit/component test |
| `fetchAvailableModels` selects CLI UA | selects IDE `USER_AGENT` | adapter request capture | request UA equals CLI string; e2e replay observes it | Component/e2e test |
| other calls keep IDE UA | another call uses CLI UA | adapter header law | loadCodeAssist/onboardUser/stream/quota/userinfo UA equals IDE `USER_AGENT` | Component test |

## Required data, fixtures and oracles

Fixed clocks, synthetic accounts `a@example`/`b@example`/`missing@example`, separately authored model-list
fixtures with disjoint id sets, memory fakes at existing ports. Run the original suite first; each killing test
passes original and fails the intended mutant for the expected reason. Record tool-classified timeouts separately and
budget the normal test runtime; no timeout inflation.

## Equivalence review

Any claimed equivalent mutation needs a proof over all allowed inputs and an inline `# pragma: no mutate` marker
naming the operator and equivalence at the exact source location. Difficulty reaching a branch, flaky timing, or
missing assertion is not equivalence. Unloaded assigned files count as no-coverage, not excluded.

## Isolation and cleanup

Mutation runs in isolated copies per runner; never leave mutated production files in the working tree. Reset fakes
and mutable state between mutants; compare source digest before/after; remove owned workdirs by explicit paths and
prove absence; retain only reports.

## Required diagrams

**Flowchart: mutation adjudication**

![2026-12-22-22-53-antigravity-account-roster-mutation-cases](2026-12-22-22-53-antigravity-account-roster-mutation-cases.drawio.svg)

## Project-command bindings and binary gates

- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`: changed-file mutation: `bun scripts/gate/mutation.ts --scope packages/core/src/domain/accounts.ts --scope packages/provider-antigravity/src/domain/constants.ts --scope packages/provider-antigravity/src/adapters/outbound/antigravity-api-client.ts --jobs 2` (exact runner flags per its help) → exit 0; score 100%, survived 0, no-coverage 0, tool errors 0. If the runner command differs, the plan binds the measured invocation; no arbitrary command is claimed executable without verification.
- Full final gate: `bun scripts/gate/mutation.ts` over the architecture-assigned scope → exit 0; score 100%; every survivor has a killing test or approved inline proof.
- Original tests: `bun test packages/core/tests/unit/account-roster.test.ts packages/provider-antigravity/tests/unit/client-profile.test.ts packages/provider-antigravity/tests/component/adapters.test.ts apps/proxy/tests/component/account-roster.test.ts` → exit 0; new tests pass original.
- Report/scope check: `bun run verify` and report validation → exit 0; missing assigned files 0.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-mutation-cases.drawio` | flowchart | Flowchart: mutation adjudication | none | top |
