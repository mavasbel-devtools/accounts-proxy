# Delivery plan — antigravity account roster

![2026-12-22-22-53-antigravity-account-roster-plan](../design/2026-12-22-22-53-antigravity-account-roster-plan.drawio.svg)

## Header

| Field | Value |
|---|---|
| Objective | Align the proxy's shared Google account, make the `antigravity`/`relay-agy` account commands use one consistent account store and active-account roster, and send the measured agy CLI User-Agent on `fetchAvailableModels` so the upstream returns the full roster |
| Repository | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` |
| Session record | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/sessions/ses_d9a4a978bffePcXS1fkzerdvlo.md` |
| Worktree | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/fix-antigravity-account-roster` |
| Base commit | `b770f8ea1bec18f351172471c243b3042c84ca4a` |
| Plan file | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-22-53-antigravity-account-roster-plan.md` |
| Approval sidecar path | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-22-53-antigravity-account-roster-plan.md.sha256` |
| Authorization source | Plannotator round 01 approved (2026-12-22); result `/Users/mavasbel/.opencode/plan/reviews/antigravity-account-roster-01.json`; plan-change amendment 01 approved by explicit user instruction in this session (2026-12-23, “Please write the full detailed plan amendment and proceed”) |
| Scratch | `/private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-22-22-53-antigravity-account-roster-plan` |

## Scope and exclusions

Deliverables: (1) the one-line account-owner alias `relay-agy → antigravity` in
`packages/core/src/domain/accounts.ts`; (2) unit, component and e2e tests proving shared account administration and
active-account roster refresh for both providers; (3) a measured `MODEL_LIST_USER_AGENT` constant and use on
`AntigravityApiClient.fetchAvailableModels` only, with unit/component/e2e proof that the request carries the agy CLI
User-Agent and exposes the full upstream roster; (4) documentation updates in README, providers/API/client-setup
references, AGENTS wire laws and design documents; (5) measured, sanitized reference captures with checksum sidecars
(the 2026-12-22 account capture and the 2026-12-23 User-Agent capture); (6) operator account alignment and live
verification of both provider lists against the measured target ids.

Preserved behavior: accounts.json format and contents of unrelated accounts; the pinned Antigravity IDE client
profile and User-Agent for every non-model-list call; `fetchAvailableModels` request body unchanged; reference
catalog rules M1–M6; model-list cache keys and refresh/failure rules; no automatic account rotation; no credential
import from `agy`/Antigravity/OpenCode; all six other providers. Non-goals: changing the generation/stream
User-Agent or client-profile constants, replacing `agy`, building the provider list from `models.opencode.ai`,
automatic account selection, new login method for `relay-agy`, and changing other upstream request shapes.
Credentials boundary: the operator signs in through the browser or already has the active account; no credential is
printed, copied, or written into an artifact; test homes use synthetic accounts. Irreversible actions: none; the
prior account remains stored and can be reselected with `account use antigravity <old-id>`.

## Architecture and scenarios

- Product tree: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree.md`
- Architecture tree: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-architecture-tree.md`
- Implementation design: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design.md`
- Scenarios: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios.md`
- Quality design: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md`
- Tier tests: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests.md`
- Mutation cases: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-mutation-cases.md`
- CLI contract: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-cli-contract.md`
- Contract tests: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-contract-tests.md`
- Root cause: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-root-cause.md`
- Reference capture: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-reference-capture.md`
- Reader document: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-reader-document.md`
- Measured capture (account roster): `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json` and `.sha256`
- Measured capture (User-Agent gate): `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` and `.sha256`

## Plan structure

Five ordered stages: 1 readiness and baseline; 2 shared account ownership and tests; 3 model-list User-Agent fix
and proof; 4 operator account alignment and live roster proof; 5 final gate, integration and closure. Each stage
ends green before the next stage starts. The plan diagram shows every stage and step with its runner.

## Selected artifacts and requirements

| Trigger evidence | Template source (absolute) | Completed artifact (absolute) | Requirement or scenario authority | Applicable control |
|---|---|---|---|---|
| Any code change | `/Users/mavasbel/.config/opencode/skills/coding-foundation/assets/templates/designs/documents/foundation/product-tree.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree.md` | capability ownership and scenarios | feature delivery; start |
| Any code change | `.../coding-foundation/.../architecture-tree.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-architecture-tree.md` | node allocation and dependency rules | verification gates |
| Any code change | `.../coding-foundation/.../implementation-design.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design.md` | before/after and regression gates | verification gates |
| Any code change | `.../coding-quality/.../quality-design.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md` | quality, tier, traceability, e2e, mutation sections | verification gates |
| Code change / capability | `.../coding-quality/.../scenario-specification.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios.md` | acceptance examples | feature delivery |
| Code change | `.../coding-quality/.../tier-test-cases.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests.md` | unit/component/live/e2e cases | verification gates |
| Code change | `.../coding-quality/.../mutation-killing-cases.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-mutation-cases.md` | mutation ledger | verification gates |
| CLI interface change | `.../coding-interfaces/.../cli-or-file-contract.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-cli-contract.md` | CLI invocation/output/exit contract | api change extension |
| CLI interface change | `.../coding-interfaces/.../contract-test-cases.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-contract-tests.md` | consumer/provider compatibility ledger | api change extension |
| CLI interface change | `.../coding-interfaces/.../api-change.md` | this plan `API change extension` section | contract delta/cutover | in plan |
| Defect root cause | `.../coding-operations/.../root-cause-analysis.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-root-cause.md` | reproducible issue/hypotheses | closure |
| Captured external reference | `.../coding-knowledge/.../reference-capture.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-reference-capture.md`, `docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json` and `docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` | capture identity/checksum/claims | closure |
| README/user guide | `.../coding-knowledge/.../reader-document.md` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-reader-document.md` | reader setup and recovery | feature delivery |
| Code change, capability | `/Users/mavasbel/.config/opencode/skills/coding-planning/assets/templates/plans/extensions/feature-delivery.md` | this plan `Feature delivery` section | slices and acceptance | in plan |
| Code change | `/Users/mavasbel/.config/opencode/skills/coding-planning/assets/templates/plans/controls/verification-gates.md` | this plan `Verification gates` and `Whole gate` sections | tier ledger and granularity | in plan |
| Start | `/Users/mavasbel/.config/opencode/skills/coding-planning/assets/templates/plans/controls/start.md` | this plan `Start` section and Step 1 | baseline and worktree | in plan |
| Review | `/Users/mavasbel/.config/opencode/skills/coding-planning/assets/templates/plans/controls/review-rounds.md` | this plan `Review rounds` section | Plannotator round and approval | in plan |
| Closure | `/Users/mavasbel/.config/opencode/skills/coding-planning/assets/templates/plans/controls/closure.md` | this plan `Closure` section and Steps 9–10 | integration/residue/session close | in plan |

Exclusion register: data persistence unchanged (accounts.json schema/bytes preserved); security boundary unchanged
(same local CLI and credentials; no new secret flow); reliability/performance unchanged (no new service process);
rollout wave not applicable (local CLI/account operation; no deployment); incident postmortem not applicable (defect
root cause only); UI/experience not applicable (CLI). Reviewer: main.

## Step contracts

| Stage | Step | Outcome | Dependencies | Executor | Progress number |
|---|---|---|---|---|---|
| 1 | 1. Baseline and worktree | Isolated worktree at base with recorded whole-gate baseline | plan approval | main | 1/1 |
| 2 | 2. Shared account owner alias and unit proof | `relay-agy` maps to antigravity store in code and unit tests | Step 1 | subagent builder | 1/1 |
| 2 | 3. Component/e2e account roster proof | Component/e2e tests for shared account admin and active-account roster refresh | Step 2 | subagent builder | 1/1 |
| 2 | 4. Documentation and evidence sync | README/providers/API/client setup and reference capture agree with code | Steps 2–3 | subagent builder | 1/1 |
| 3 | 5. Model-list User-Agent constant and adapter proof | `fetchAvailableModels` sends measured agy CLI User-Agent; other calls keep IDE User-Agent; unit/component proof | Step 4 | subagent builder | 0/1 |
| 3 | 6. End-to-end User-Agent and roster proof | E2E proves replay upstream receives CLI User-Agent and both providers expose the expanded roster; negatives preserved | Step 5 | subagent builder | 0/1 |
| 3 | 7. User-Agent docs, capture and diagram sync | Root-cause/design/docs/AGENTS agree with code; new capture checksum verified; docs and diagram gates green | Steps 5–6 | subagent builder | 0/1 |
| 4 | 8. Operator account alignment and live roster proof | Proxy active account aligned; both providers list measured target roster; evidence recorded | Steps 2–7 + operator sign-in | main/operator | 0/1 |
| 5 | 9. Final whole gate | Whole gate green against baseline; mutation/coverage/docs/granularity green | Step 8 | main | 0/1 |
| 5 | 10. Integration, cleanup and closure | Commit/integrate by user choice; worktree removed; residue gone; session record closed | Step 9 + user choice | main | 0/1 |

### Stage 1 — Readiness and baseline

#### Step 1. Baseline and worktree

| Contract field | Completed value |
|---|---|
| Outcome | Isolated worktree `worktrees/fix-antigravity-account-roster` created from base; whole-gate baseline output recorded in scratch |
| Inputs | Approved plan digest `shasum -a 256 -c {plan}.sha256` → OK; base `b770f8ea`; main checkout status recorded |
| Writable scope | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/fix-antigravity-account-roster` (new worktree only); scratch plan directory |
| Untouched scope | main working tree tracked files; `.cache/accounts.json`; operator sign-in; existing worktrees |
| Commands | `git status --short --branch`; `git worktree add -b fix-antigravity-account-roster worktrees/fix-antigravity-account-roster b770f8ea1bec18f351172471c243b3042c84ca4a`; in worktree `bun install --frozen-lockfile` if required by repo; run `bun run verify` with output to scratch baseline log |
| Expected binary gates | `test -d worktrees/fix-antigravity-account-roster` → 0; `git branch --show-current` in worktree → `fix-antigravity-account-roster`; `git rev-parse HEAD` → base; baseline log has `GATE: PASS` or recorded pre-existing failures with exact names; no new changes in main |
| Recovery | On collision/dirty worktree: stop before creation/use, report existing path; on baseline failure: stop before edits and record failing command/owner; remove only the newly created clean worktree if authorized |
| Retained items | scratch baseline log; scratch pre-change status snapshot |
| Progress number | 0/1 |

### Stage 2 — Shared account ownership and proof

#### Step 2. Shared account owner alias and unit proof

| Contract field | Completed value |
|---|---|
| Outcome | `ACCOUNT_OWNER` maps `"relay-agy": "antigravity"`; unit test file `packages/core/tests/unit/account-roster.test.ts` proves alias and `activeAccount` selection/negatives |
| Inputs | Step 1 green; `packages/core/src/domain/accounts.ts`; `packages/core/tests/unit/domain.test.ts` patterns |
| Writable scope | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/fix-antigravity-account-roster/packages/core/src/domain/accounts.ts`; `/.../worktrees/fix-antigravity-account-roster/packages/core/tests/unit/account-roster.test.ts` |
| Untouched scope | other provider mappings; account file format; all adapters; client profile; reference catalog |
| Commands | in worktree: `bun test packages/core/tests/unit/account-roster.test.ts`; `bun run typecheck`; `bun run test:arch`; `bun test packages/core/tests/unit/domain.test.ts` |
| Expected binary gates | all exit 0; `bun test` shows 7/7 row cases passed, failed 0; `bun run typecheck` exit 0; `bun run test:arch` exit 0 |
| Recovery | If typecheck/arch fails, revert only the owned map/test edit; if a pre-existing baseline failure appears, compare with Step 1 baseline and stop if new; rollback owner: main |
| Retained items | changed source and unit test (deliverables); scratch test logs |
| Progress number | 1/1 on green |

#### Step 3. Component and e2e account roster proof

| Contract field | Completed value |
|---|---|
| Outcome | Component and e2e tests prove `account list/use/remove relay-agy` shares the antigravity pool and both catalogs refresh on active-account switch; no new scenario tags are added unless the design registry is updated by an approved plan change |
| Inputs | Step 2 green; existing `apps/proxy/tests/component` and `apps/proxy/tests/e2e` helpers (`makeHome`, replay upstreams, `removeTemporary`) |
| Writable scope | worktree `apps/proxy/tests/component/account-roster.test.ts`; `apps/proxy/tests/e2e/account-roster.test.ts`; worktree test fixtures under `apps/proxy/tests/component/fixtures/account-roster/` if needed; no production files other than Step 2 |
| Untouched scope | existing published tests (unless an existing expectation must change through plan amendment); real `.cache`; credentials; other providers |
| Commands | in worktree: `bun test apps/proxy/tests/component/account-roster.test.ts`; `bun test apps/proxy/tests/e2e/account-roster.test.ts`; `bun run test:e2e`; `bun run coverage:merged` |
| Expected binary gates | targeted tests exit 0 with positive+negative cases for both use cases; `bun run test:e2e` exit 0; `bun run coverage:merged` exit 0 with exact 100% lines/branches over assigned scope; `bun run test:arch` exit 0 |
| Recovery | On failing test, correct owned test or acceptable Step 2 code only; if a production change outside Step 2 is needed, stop and request plan amendment; preserve temp-home cleanup even on failure |
| Retained items | new tests/fixtures (deliverables); scratch test logs and coverage report |
| Progress number | 1/1 on green |

#### Step 4. Documentation and evidence sync

| Contract field | Completed value |
|---|---|
| Outcome | README, provider/API/client-setup references and account commands documentation state shared account and account-scoped roster; measured capture sidecar verified; `docs-in-step`, docs lint and reference integrity pass |
| Inputs | Steps 2–3 green; exact CLI output from new tests; measured capture `docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json` and sidecar |
| Writable scope | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/README.md`; `/.../docs/reference/2026-10-17-19-26-providers.md`; `/.../docs/reference/2026-10-17-19-26-proxy-api.md`; `/.../docs/reference/2026-10-17-19-26-client-setup.md`; `/.../docs/design/2026-12-22-22-53-antigravity-account-roster-*.md`; `/.../docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json(.sha256)`; worktree docs copies only if required by docs tests, preserving session docs as canonical |
| Untouched scope | `docs/decisions.md` unless required; other historical references; client profile constants; upstream rules; AGENTS wire laws |
| Commands | in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` or worktree as applicable: `bun run lint:docs`; `bun test apps/proxy/tests/unit/docs-in-step.test.ts apps/proxy/tests/e2e/docs.test.ts`; `shasum -a 256 -c docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json.sha256`; `python3 -m json.tool docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json >/dev/null` |
| Expected binary gates | each exit 0; `lint:docs` PASS with 0 broken links; docs-in-step/docs e2e exit 0; checksum `OK`; JSON valid; no secrets/emails in diff (redaction check) |
| Recovery | If a docs test needs code shape not in plan, stop for amendment; if checksum mismatch, do not regenerate silently: restore authoritative capture from its recorded bytes and report; if lint fails, correct owned links only |
| Retained items | updated docs; measurement capture + sidecar; scratch docs check logs |
| Progress number | 1/1 on green |

### Stage 3 — Model-list User-Agent fix and proof

#### Step 5. Model-list User-Agent constant and adapter proof

| Contract field | Completed value |
|---|---|
| Outcome | `MODEL_LIST_USER_AGENT` is exported from Antigravity domain constants with the measured agy CLI User-Agent; `AntigravityApiClient.fetchAvailableModels` sends that header; every other upstream call keeps `USER_AGENT`; unit/component tests assert both the exact header and unchanged body/urls |
| Inputs | Step 4 green; measured capture `docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json`; `packages/provider-antigravity/src/domain/constants.ts`; `packages/provider-antigravity/src/adapters/outbound/antigravity-api-client.ts`; `packages/provider-antigravity/tests/unit/client-profile.test.ts`; `packages/provider-antigravity/tests/component/adapters.test.ts` |
| Writable scope | worktree `packages/provider-antigravity/src/domain/constants.ts`; `packages/provider-antigravity/src/adapters/outbound/antigravity-api-client.ts`; `packages/provider-antigravity/tests/unit/client-profile.test.ts`; `packages/provider-antigravity/tests/component/adapters.test.ts` |
| Untouched scope | `ANTIGRAVITY_PROFILE` and its IDE User-Agent; `streamGenerateContent`, `loadCodeAssist`, `onboardUser`, `retrieveUserQuotaSummary`, `fetchUserInfo` headers/bodies; model catalog mapping/rules; reference catalog; other providers; docs |
| Commands | in worktree: `bun test packages/provider-antigravity/tests/unit/client-profile.test.ts packages/provider-antigravity/tests/component/adapters.test.ts`; `bun run typecheck`; `bun run test:arch` |
| Expected binary gates | tests exit 0; `MODEL_LIST_USER_AGENT` equals `antigravity/cli/1.6.3 (aidev_client; os_type=linux; arch=amd64; cl=1050865876; auth_method=consumer)`; `fetchAvailableModels` request has `user-agent` equal to it and body `{}`; all other captured calls still have `USER_AGENT`; typecheck and arch exit 0 |
| Recovery | If a header test fails, correct only the constant or the single model-list call; never change the global `USER_AGENT`; if a new request shape is needed, stop for amendment; rollback is the owned constant/header change |
| Retained items | changed constants/client and adapter tests (deliverables); scratch test logs |
| Progress number | 0/1 |

#### Step 6. End-to-end User-Agent and roster proof

| Contract field | Completed value |
|---|---|
| Outcome | E2E proves the proxy sends the measured CLI User-Agent on model-list requests and both `antigravity` and `relay-agy` expose an expanded fixture roster; existing negative cases for malformed/error responses and kept-list fallback stay green |
| Inputs | Step 5 green; worktree `apps/proxy/tests/e2e/account-roster.test.ts`; replay upstream `tests/support/e2e/upstreams.ts`; expanded model-list fixture with target ids (`gemini-4-neon-low`, `gemini-helium-high`, `gemini-pro-orchestrator`) |
| Writable scope | worktree `apps/proxy/tests/e2e/account-roster.test.ts`; worktree e2e fixtures under `apps/proxy/tests/e2e/` if needed; no production files |
| Untouched scope | existing production code (Step 5 only); other e2e suites; real `.cache`; credentials; reference catalog |
| Commands | in worktree: `bun test apps/proxy/tests/e2e/account-roster.test.ts`; `bun run test:e2e`; `bun run coverage:merged`; `bun run test:arch` |
| Expected binary gates | targeted e2e test exit 0; replay request observation shows `user-agent` equals `MODEL_LIST_USER_AGENT`; both providers' model answers include all fixture target ids; negative cases exit 0 with kept-list/malformed behavior unchanged; `test:e2e` and `coverage:merged` exit 0 with 100% lines/branches |
| Recovery | On failing test, correct owned test or Step 5 code only; if a design/protocol change is needed, stop for amendment; preserve temp-home cleanup; no skipped e2e cases |
| Retained items | updated e2e test/fixtures (deliverables); scratch logs and coverage report |
| Progress number | 0/1 |

#### Step 7. User-Agent docs, capture and diagram sync

| Contract field | Completed value |
|---|---|
| Outcome | Root-cause analysis, implementation/scenario/quality/tier/mutation/reference/reader documents, README, providers/API/client-setup references, AGENTS wire laws and diagrams agree with the measured User-Agent fix; new capture JSON and sidecar are valid and immutable; docs/diagram gates green |
| Inputs | Steps 5–6 green; new capture `docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` and sidecar; existing design set and diagrams |
| Writable scope | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/README.md`; `/.../AGENTS.md`; `/.../docs/reference/2026-10-17-19-26-providers.md`; `/.../docs/reference/2026-10-17-19-26-proxy-api.md`; `/.../docs/reference/2026-10-17-19-26-client-setup.md`; `/.../docs/design/2026-12-22-22-53-antigravity-account-roster-*.md`; `/.../docs/design/2026-12-22-22-53-antigravity-account-roster-*.drawio` and `.drawio.svg`; `/.../docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` and `.sha256`; worktree docs copies only if required by docs tests, preserving session docs as canonical |
| Untouched scope | old capture `docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json` and sidecar remain byte-identical; `docs/decisions.md` unless an amendment requires it; unrelated historical references; client profile constants |
| Commands | in main/worktree as applicable: `bun run lint:docs`; `bun test apps/proxy/tests/unit/docs-in-step.test.ts apps/proxy/tests/e2e/docs.test.ts`; `shasum -a 256 -c docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json.sha256`; `shasum -a 256 -c docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json.sha256`; `python3 -m json.tool` on both measurement files; diagram gate commands for each diagram in the plan/design tables |
| Expected binary gates | all exit 0; `lint:docs` PASS 0 broken links; docs-in-step/e2e exit 0; both checksums `OK`; both JSON valid; diagram freshness/embed/box_check gates all pass; no secrets/emails in diff |
| Recovery | If checksum mismatch on old capture, restore bytes and report; if new capture has a defect, regenerate it from a fresh redacted measurement and record the new digest, never edit in place; if docs test reveals code mismatch, amend code via owning step only |
| Retained items | updated docs/diagrams; new capture + sidecar; scratch docs/diagram logs |
| Progress number | 0/1 |

### Stage 4 — Operator account alignment and live roster proof

#### Step 8. Operator account alignment and live roster proof

| Contract field | Completed value |
|---|---|
| Outcome | Proxy active `antigravity` account is the account whose upstream roster matches the target; both `antigravity` and `relay-agy` list that roster after refresh; prior account remains stored; evidence recorded without secrets |
| Inputs | Steps 2–7 green; operator sign-in to the target Google account (current active account redacted as epistelabs); measured captures |
| Writable scope | operator-owned `.cache/accounts.json` through proxy login/account commands; `.cache/state/` model caches through `models --refresh`; session record evidence section; scratch operator log (redacted) |
| Untouched scope | external Antigravity/`agy` sign-in; other providers' accounts; code and docs; no credential copied into artifacts |
| Commands | in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`: `bun run proxy account list antigravity`; if target account absent, `bun run proxy login antigravity` (operator chooses target Google account in browser); `bun run proxy account use antigravity <target-id>` if already stored; `bun run proxy account list relay-agy`; `bun run proxy models --refresh`; `bun run proxy models antigravity`; `bun run proxy models relay-agy`; compare reported ids to `docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` with a redacted count/diff script (no emails) |
| Expected binary gates | `account list relay-agy` matches antigravity accounts; both provider model lists include every target id from the measured capture (missing target ids 0); refresh exits 0; measured count recorded (40 at capture time; if upstream changed, record new measured list); prior account id still present in `account list antigravity`; no secret/email printed in recorded evidence |
| Recovery | Wrong account selected → `bun run proxy account use antigravity <prior-id>` restores prior active choice; failed sign-in leaves stored accounts unchanged and Stage 4 blocked; if target ids remain missing, record the exact missing ids and block instead of claiming completion; no credential deletion without authorization |
| Retained items | redacted operator verification log in scratch/session record; measured captures remain; no credential artifact |
| Progress number | 0/1 on green; blocked if sign-in unavailable or target ids differ |

### Stage 5 — Final gate, integration and closure

#### Step 9. Final whole gate

| Contract field | Completed value |
|---|---|
| Outcome | Whole gate green on worktree after all code/test changes; affected gates, coverage, mutation, docs, granularity and operator evidence recorded |
| Inputs | Steps 2–8 green; baseline log from Step 1; worktree diff inventory |
| Writable scope | worktree test/source changes already in scope; scratch gate logs; session record final gate section |
| Untouched scope | main tracked files (until integration); `.cache`; other worktrees; operator external state |
| Commands | in worktree: `bun run verify`; `bun run test:arch`; `bun run lint:docs`; `bun scripts/gate/granularity-report.ts`; `bun scripts/gate/mutation.ts` (whole assigned scope); `shasum -a 256 -c` both capture sidecars; compare changed path inventory with plan |
| Expected binary gates | `bun run verify` exit 0 `GATE: PASS` with no new failures vs baseline; `test:arch` 0; `lint:docs` exit 0; granularity PASS missing 0; mutation score 100% survived/no-coverage 0; both checksums OK; no unrelated path changes |
| Recovery | On any new failure: return to owning step, fix only within approved scope; if design/gate change needed, request amendment; preserve baseline and failed logs; do not waive failures |
| Retained items | gate logs in scratch; final evidence summary in session record |
| Progress number | 0/1 on green |

#### Step 10. Integration, cleanup and closure

| Contract field | Completed value |
|---|---|
| Outcome | User chooses merge or pull request; main integrates per choice; worktree removed; residue deleted/proved absent; session record closed with final status |
| Inputs | Step 9 green; user integration choice; `Retained` table |
| Writable scope | main checkout integration changes per user choice; session record; scratch deletion of owned files; no destructive changes outside owned worktree/docs |
| Untouched scope | unrelated files/worktrees; historical captures; operator external sign-in |
| Commands | record user choice; integration command per choice; run whole gate on target after merge; `git worktree remove worktrees/fix-antigravity-account-roster` (only after clean verification); residue checks `test ! -e {absolute path}` per owned path; update session record Status and final gate |
| Expected binary gates | worktree clean before removal; target HEAD recorded; whole gate on target exit 0; `git worktree list` no feature worktree; each deleted residue `test ! -e` → 0; session record has final status, changed paths, retained items, open work |
| Recovery | On integration conflict/dirty target: stop, preserve user work, report conflict; on failed post-integration gate: restore owned integration or report PR; never force-remove dirty worktree; residue unknown origin retained and reported |
| Retained items | deliverables and approved plan/digest; review result file; session record; any retained scratch evidence per plan |
| Progress number | 0/1 on closure green |

## Delegation map

| Step | Delegated to | Own scratch subdirectory | Gates main re-runs |
|---|---|---|---|
| 1 Baseline and worktree | main (never delegated) | `/private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-22-22-53-antigravity-account-roster-plan/step1` | worktree identity, baseline checks |
| 2 Account owner and unit proof | subagent builder | `.../step2` | `bun test packages/core/tests/unit/account-roster.test.ts`, typecheck, arch |
| 3 Component/e2e proof | subagent builder | `.../step3` | targeted component/e2e tests, coverage |
| 4 Docs and evidence sync | subagent builder | `.../step4` | lint docs, docs-in-step, capture checksum |
| 5 Model-list User-Agent constant and adapter proof | subagent builder | `.../step5` | provider-antigravity unit/component tests, typecheck, arch |
| 6 End-to-end User-Agent and roster proof | subagent builder | `.../step6` | e2e account-roster test, e2e/merged coverage |
| 7 User-Agent docs, capture and diagram sync | subagent builder | `.../step7` | lint docs, docs-in-step, both capture checksums, diagram gates |
| 8 Operator alignment | main/operator (never delegated) | `.../step8` | account/models commands and redacted evidence |
| 9 Final gate | main (never delegated) | `.../step9` | whole gate, mutation, docs, granularity |
| 10 Integration/closure | main (never delegated) | `.../step10` | target gate, worktree removal, residue, session record |

Each delegated brief carries this step's nine fields plus writable/untouched paths, own scratch subdirectory, gaps
reported, no commit/push/release. Subagents escalate unknown gate/design gaps to main, never to the user.

## Execution and cache isolation

1. Approval check (`shasum -a 256 -c` → OK) before Step 1. Worktree creation in Step 1; baseline before first edit.
2. Documents stay in the session's `docs/`; code changes and tests occur in the named worktree. If a worktree test
   requires a design document, copy only the approved document path into the worktree for the test, record the copy
   in the path inventory, and never make the worktree docs the canonical edited copy.
3. `TMPDIR`, Bun cache, coverage, mutation, bytecode and package caches point below the plan scratch; record original
   environment values and restore them after gates. Test temp homes live under `os.tmpdir()` through
   `tests/support/temporary.ts` and are removed.
4. Retry maxima: targeted test/gate retries stop at 3 attempts with improving failure count; review loop stops at
   the planning skill's rule; no infinite loops. Each retry records the progress number.

## Whole gate

| Check | Command and working directory | Expected binary result | Evidence path | Applicability reason |
|---|---|---|---|---|
| Typecheck | `bun run typecheck` in worktree | exit 0 | scratch `step9-typecheck.log` | code scope |
| Unit+component+arch coverage | `bun run coverage` in worktree | exit 0, exact 100% unit+component+arch coverage scope, no missing file | scratch `step9-coverage.log` | code scope |
| Build | `bun run verify` build step (or `bun build apps/proxy/src/main/cli.ts --target bun --outfile dist/accounts-proxy.js`) in worktree | exit 0; bundle exists | scratch `step9-build.log` | code scope |
| E2E + coverage | `bun run test:e2e` in worktree | exit 0; E2E-only lines/branches 100%; no missing journey | scratch `step9-e2e.log` | code scope |
| Merged coverage | `bun run coverage:merged` in worktree | exit 0; 100% merged | scratch `step9-merged.log` | code scope |
| Recon parity | commands from `scripts/gate/verify.ts` (Claude 2.1.304, Antigravity 1.107.0, OpenCode 2.1.1 runs) in worktree | each exit 0 | scratch `step9-parity.log` | unchanged wire shape preservation |
| Docs lint | `bun run lint:docs` in repo/worktree | exit 0, broken links 0 | scratch `step9-docs.log` | docs change |
| Granularity | `bun scripts/gate/granularity-report.ts` in worktree | exit 0, PASS, missing 0 | scratch `step9-granularity.log` | test granularity |
| Mutation | `bun scripts/gate/mutation.ts` whole assigned scope in worktree | exit 0, score 100%, survived/no-coverage 0 | scratch `step9-mutation.log` | code scope |
| Diagram gate | for each diagram in the plan/design tables: `test {file}.drawio.svg -nt {file}.drawio && grep -c '<svg[^<>]*content=' {file}.drawio.svg` → `1`; `test -e {linked svg}` → `0`; `python3 .../box_check.py {file}.drawio` → `ok` in `docs/design` | all exit 0 | scratch `step9-diagrams.log` | docs/diagrams |
| Capture checksums | `shasum -a 256 -c docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json.sha256` and `shasum -a 256 -c docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json.sha256` | both exit 0 `OK` | scratch `step9-captures.log` | reference evidence |

## Required diagrams

Main diagram: one **plan** diagram titled `Plan: antigravity account roster` showing stages 1–5 and every step with
its runner. It is never split or zoomed. Each selected control contributes steps inside the stages, never its own
stage. Changed design diagrams are listed in the Diagrams table with their host documents.

## Failure and rollback

Failure triggers: baseline/new gate failure, wrong account, failed browser sign-in, missing model ids after
refresh, docs/granularity failure, integration conflict. Last reversible point: before Step 8 live account change
(worktree code can be reverted; prior account stays stored). Rollback authority: main/user; code rollback reverts
only the owned map/UA constant/docs/tests; account rollback is `bun run proxy account use antigravity <prior-id>`;
capture and review files are immutable. Data compatibility: accounts.json format unchanged; no migration. A design or gate
change stops for the plan-change control; never weaken a gate.

## Retained

| Absolute path | Reason |
|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-22-53-antigravity-account-roster-plan.md` and `.sha256` | approved plan and digest |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-22-22-53-antigravity-account-roster-*.md` and `.drawio`/`.drawio.svg` | design documents and diagrams |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-22-22-53-antigravity-account-roster/measurement.json` and `.sha256` | measured reference capture (account roster) |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` and `.sha256` | measured reference capture (User-Agent gate) |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/sessions/ses_d9a4a978bffePcXS1fkzerdvlo.md` | session record |
| `/Users/mavasbel/.opencode/plan/reviews/antigravity-account-roster-01.json` | review result file (created by review round) |
| `/private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-22-22-53-antigravity-account-roster-plan/` | scratch evidence until closure; delete after closure per residue control |

## Completion

1. Run Plannotator review rounds until a clean pass or the review-loop stop; record decisions/findings.
2. Bind approved plan: `shasum -a 256 /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-22-53-antigravity-account-roster-plan.md > /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-22-53-antigravity-account-roster-plan.md.sha256`.
3. Verify: `shasum -a 256 -c /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-22-53-antigravity-account-roster-plan.md.sha256` → exit 0, `OK`.
4. Record final gate evidence, user merge/PR choice, residue closure and final session status.

## Review rounds

| Round | Artifact and version | Privacy flags | Reviewer | Finding counts | Result file | Decision |
|---|---|---|---|---|---|---|
| 01 | plan + selected design documents at current draft digest | `PLANNOTATOR_SHARE=disabled NO_ANON_PING=1` | user via Plannotator | 0 high, 0 medium, 0 low; approved | `/Users/mavasbel/.opencode/plan/reviews/antigravity-account-roster-01.json` | approved |

## Plan change

| Change request | Recorded in | Why | Approval | Status |
|---|---|---|---|---|
| Amendment 01: add the measured model-list User-Agent fix, tests, capture and docs | this plan; dependent design documents | Stage 4 live attempt after account alignment still returned 18; fresh measurement showed the agy CLI User-Agent returns 40 upstream models including all 23 `agy` ids, while nine earlier UA variants missed the exact string | explicit user instruction in this session, 2026-12-23, “Please write the full detailed plan amendment and proceed”; original Plannotator approval remains the base authorization | approved, executed from Step 5 |

Replanning rule: amendment 01 changes the plan artifacts, digest, scope, step contracts and gates before execution
resumes; the old approval does not authorize the changed scope. Blocks and dependent artifacts: Step 4 docs remain
valid for shared account administration but are corrected for the roster cause; Steps 2–4 stay green; new Steps 5–7
add code/tests/docs; old Step 5 operator proof becomes Step 8 and now runs after the UA fix; final gate/integration
become Steps 9–10.

Changed artifacts: `docs/design/2026-12-22-22-53-antigravity-account-roster-root-cause.md` (H1/H4/cause updated;
new capture linked), `architecture-tree.md` (UA constant and measured 40/18 gate), `implementation-design.md`
(before/after and writable boundary include UA constant), `scenarios.md` (model-list User-Agent rule/acceptance),
`quality-design.md` (measurement/oracle and matrix), `tier-tests.md` (unit/component/e2e UA cases),
`mutation-cases.md` (UA mutant rows), `reference-capture.md` (two capture identities/claims/checksums),
`reader-document.md` (operator explanation), `plan.drawio`/`.svg` (stages 1–5), `root-cause.drawio`/`.svg` and
`root-cause-flowchart-diagnosis.drawio`/`.svg` (UA diagnosis), plus new capture
`docs/reference/2026-12-23-10-08-antigravity-account-roster-ua/measurement.json` and `.sha256`; README,
`docs/reference/2026-10-17-19-26-{providers,proxy-api,client-setup}.md` and `AGENTS.md` (wire law). No design
scenario identity or test tag family is renamed; `uc-roster-refresh` keeps the same tag and gains UA cases.

Digest proof: after this amendment, run `shasum -a 256 /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-22-53-antigravity-account-roster-plan.md > /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-22-22-53-antigravity-account-roster-plan.md.sha256` and `shasum -a 256 -c ...` → `OK`; the approval covers this new digest. Resumed step at approval: Step 5 with Steps 1–4 completed (4/10). Stale approvals: the original digest no longer binds; no execution past Step 4 may use it.

## Feature delivery

| User outcome | Capability | Architecture node | Scenarios | Release evidence |
|---|---|---|---|---|
| Shared account admin through relay-agy | `manage shared Google account` | `accountOwner`, `AccountAdminService`, `AccountCommand` | `uc-shared-account` | unit/component/e2e tests; CLI contract |
| Both provider lists follow active account | `observe active account roster` | `AntigravityCatalog`, `RelayAgyCatalog` | `uc-roster-refresh` | component/e2e tests; model-list fixtures |
| Both provider lists expose full upstream roster | `request model list with measured CLI User-Agent` | `MODEL_LIST_USER_AGENT`, `AntigravityApiClient.fetchAvailableModels` | `uc-roster-refresh` | provider-antigravity unit/component tests; e2e account-roster; new capture; Step 8 live proof |
| Operator sees full roster in proxy | `align account with client` | account CLI + provider catalogs | `uc-account-align` | Step 8 operator proof; measured captures |

Exposure decision: local CLI change only; no new feature flag; enabling/disablement through normal provider config
and `account use`; no production deployment wave.

## API change extension

Contract delta: `account list/use/remove <provider>` accepts `relay-agy`; it resolves to the antigravity store while
`login relay-agy` remains rejected. Upstream model-list request: `fetchAvailableModels` carries
`MODEL_LIST_USER_AGENT` (agy CLI User-Agent); all other upstream calls keep the IDE User-Agent, and no client-facing
field changes. Existing `antigravity` invocations and all other commands are compatible.
Producer: `AccountCommand` + `AccountAdminService`; consumer: operator CLI/scripts; authority: CLI contract document;
authentication: local accounts file, no new auth; errors: existing usage/unknown/store errors. Cutover is additive:
no routing flag or version negotiation; unsupported `login relay-agy` retains explicit 503 `provider_disabled`.
Consumer clearance: CLI tests and docs; reversal removes the map entry and reverts docs; old/new conformance tests
verify both `antigravity` and `relay-agy`; no persisted schema change. Boundary conformance cases and failed-cutover
recovery are in the contract test document and step 3/6 gates.

## Verification gates

| Tier | Scope | Positive cases | Negative cases | Coverage | Mutation | Command |
|---|---|---|---|---|---|---|
| unit | `accounts.ts` owner/selection; Antigravity constants | alias/fallback/selection; exact CLI model-list User-Agent and unchanged IDE User-Agent | unknown/missing active; wrong default User-Agent | reported | 100% with component | `bun test packages/core/tests/unit/account-roster.test.ts packages/provider-antigravity/tests/unit/client-profile.test.ts` |
| component | account services/catalogs; AntigravityApiClient headers/bodies | list/use/remove via relay-agy; account switch fetch; `fetchAvailableModels` CLI header and body `{}` | unknown/no active/malformed; 429/500 unchanged | reported | 100% with unit | `bun test apps/proxy/tests/component/account-roster.test.ts packages/provider-antigravity/tests/component/adapters.test.ts` |
| live | shared account operator proof | real operator roster proof with measured target ids | blocked sign-in/missing target ids recorded | not a new adapter | n/a | existing `bun run test:live` plus Step 8 operator commands |
| e2e | CLI/daemon composition root | real nested CLI/HTTP journeys; replay upstream observes CLI User-Agent and both providers list expanded fixture roster | invalid/no active/upstream failure/malformed | 100% lines+branches | none | `bun test apps/proxy/tests/e2e/account-roster.test.ts`; `bun run test:e2e` |

Granularity: existing `bun scripts/gate/granularity-report.ts` remains green; new use-case tests are named in the
tier document and are not registered as new `[feature=...]` tags unless a plan amendment updates the design
registry. Required-suite inventory and tags follow the tier/quality documents.

## Start

| Item | Command | Expected result | Saved evidence |
|---|---|---|---|
| Branch and existing work | `git status --short --branch` in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` | branch/status recorded exactly | scratch `status-before.txt` |
| Toolchain | `bun --version`, `node --version`, `drawio --version` | pinned/exact versions recorded | scratch `toolchain.txt` |
| Whole gate | `bun run verify` in worktree after creation | baseline exit/output recorded; new failures 0 relative | scratch `baseline-verify.log` |

Isolation: scratch resolved before `TMPDIR` change; `TMPDIR`, Bun/node/coverage/mutation caches inside plan scratch;
prior environment/config values recorded; `git status --porcelain` compared before/after baseline; foreign work
preserved. Worktree identity: base `b770f8ea`; branch `fix-antigravity-account-roster`; path
`/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/fix-antigravity-account-roster`; protected main and
other worktrees.

## Closure

Integration decision: user chooses merge or pull request after final gate; target ref `main`; rollback point is the
base commit and worktree branch. Pre-integration requires clean worktree, final gate green, changed paths equal plan
inventory. Post-integration runs whole gate on target and records HEAD. Removal runs only after verification; residue
inventory classifies every created/changed path; deletion proves `test ! -e {absolute path}` → 0; session record
updated with Status, final gate, changed paths, retained items and open work.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-plan.drawio` | plan | Plan: antigravity account roster | none | top |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree.drawio` | product tree | Product tree: antigravity account roster | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree-sequence-shared-account.drawio` | sequence | Sequence: shared account administration | product tree | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree-sequence-roster-refresh.drawio` | sequence | Sequence: active-account roster refresh | product tree | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-product-tree.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-architecture-tree.drawio` | architecture | Architecture: accounts-proxy | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-architecture-tree.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design.drawio` | architecture | Architecture: antigravity account roster implementation | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design-sequence-shared-account.drawio` | sequence | Sequence: shared account administration | architecture | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design-sequence-roster-refresh.drawio` | sequence | Sequence: active-account roster refresh | architecture | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-implementation-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.drawio` | context | Context: antigravity account roster | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-sequence-account-switch.drawio` | sequence | Sequence: account roster switch under catalog refresh | context | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-architecture-tests.drawio` | architecture | Architecture: antigravity account roster tests | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-test-order.drawio` | flowchart | Flowchart: test and final gate order | architecture tests | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-traceability.drawio` | flowchart | Flowchart: scenario to test traceability | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-sequence-e2e-account.drawio` | sequence | Sequence: account alignment and model list proof | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-context-e2e.drawio` | context | Context: account alignment evidence | e2e sequence | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-flowchart-mutation.drawio` | flowchart | Flowchart: mutation adjudication | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design-architecture-mutation.drawio` | architecture | Architecture: mutation scope | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-quality-design.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios-sequence-shared-account.drawio` | sequence | Sequence: shared account administration | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios-sequence-roster-refresh.drawio` | sequence | Sequence: active-account roster refresh | shared account | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-scenarios.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-cli-contract.drawio` | flowchart | Flowchart: shared account command precedence | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-cli-contract.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-cli-contract-sequence-shared-account.drawio` | sequence | Sequence: shared account command | flowchart | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-cli-contract.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-contract-tests.drawio` | sequence | Sequence: relay-agy account compatibility | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-contract-tests.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests.drawio` | architecture | Architecture: account roster component boundary | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests-component-sequence.drawio` | sequence | Sequence: shared account administration | component architecture | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests-e2e-sequence.drawio` | sequence | Sequence: account alignment and model list proof | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests-e2e-negative.drawio` | sequence | Sequence: account alignment negative paths | e2e sequence | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-mutation-cases.drawio` | flowchart | Flowchart: mutation adjudication | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-mutation-cases.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-root-cause.drawio` | sequence | Sequence: missing account models | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-root-cause.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-root-cause-flowchart-diagnosis.drawio` | flowchart | Flowchart: missing model diagnosis | sequence | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-root-cause.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-reader-document.drawio` | context | Context: account roster setup | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-reader-document.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-reader-document-flowchart-alignment.drawio` | flowchart | Flowchart: account alignment recovery | context | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-reader-document.md` |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-reference-capture.drawio` | flowchart | Flowchart: roster measurement capture | none | host: `docs/design/2026-12-22-22-53-antigravity-account-roster-reference-capture.md` |
