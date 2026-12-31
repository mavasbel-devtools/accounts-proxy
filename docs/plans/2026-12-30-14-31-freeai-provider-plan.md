# Delivery plan: FreeAI provider for accounts-proxy

![Plan diagram](../design/2026-12-30-14-31-freeai-provider-plan.drawio.svg)

- **Repository:** `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`
- **Base commit:** `d8abc6d8b8a74c36b1a33514dc3b47373a419de3`
- **Session record:** `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/sessions/ses_d9a4a978bffePcXS1fkzerdvlo.md`
- **Plan scratch:** `/private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-30-14-31-freeai-provider-plan`
- **Scope:** Add FreeAI (`https://www.freeai.com/api/v1`) as an API-key gateway provider supporting native OpenAI Chat Completions, hidden-prompt key login, live `/models` catalog with builtin fallback, opencode and pi configuration exposure, and synchronized documentation. Out of scope: format translation, OAuth/device login, account rotation, quotas, UI changes, existing provider behavior, and live vendor calls without a user-owned key.
- **Approval evidence:** Pending Plannotator review round; this version becomes executable only when the digest sidecar `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md.sha256` verifies `OK` and the session record names the approval source.
- **Progress number and flags:** 0/10 steps complete; baseline pending; whole gate pending; integration pending; no blockers; no exemptions (code project). No production read, write or external network operation is planned except public reference retrieval and local test/replay processes.

## Scope, requirements and invariants

### Requested outcomes and excluded scope

1. `freeai` is an eighth provider (`ProviderId` includes it), using the shared gateway contracts in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-gateway/src`.
2. Only native `openai-chat` is accepted for FreeAI; Anthropic Messages, OpenAI Responses and Gemini requests answer 400 `unsupported_feature` without an upstream call.
3. `login freeai` reads the key only at a hidden prompt, checks it with `GET https://www.freeai.com/api/v1/models`, stores one account only on success, and reports missing/invalid/refused keys without secret echo.
4. With a key, model listing uses live `GET /models` through the existing gateway cache and refresh policy; without a key or after list failure, the committed builtin catalog is served; malformed rows are skipped and invalid root/status is reported.
5. Native chat forwards only the shared gateway transformation: `POST /chat/completions`, bare model id, original messages/body fields, Bearer key, `x-request-id` response forwarding and `retry-after` on 429; no rotation and no silent retries.
6. opencode (`GET /opencode/config.json`) and pi (`GET /pi/models.json`) expose `ap-freeai` models when enabled and the catalog is available; disabled/unavailable provider is omitted.
7. README, AGENTS, architecture/decisions documents, current reference documents, generated model reference and `docs/architecture.drawio` are kept in exact sync with code and measured evidence.
8. Public contract capture `https://www.freeai.com/openapi.json` and `https://www.freeai.com/llms-full.txt` is stored with checksum sidecars before implementation uses its claims.

Excluded: translation of any non-chat format; streaming re-serialization; account rotation or auto-selection; quota or billing APIs; browser/device login; reading FreeAI keys from argv/environment/other clients; live proof claimed from replay; changes to existing provider packages or configurations; deletion of pre-existing files outside named residue.

### Authoritative invariants

| Invariant | Authoritative source | Check |
|---|---|---|
| Existing provider ids, aliases and formats unchanged | `AGENTS.md` section 1 and 4; this plan Scope | diff of existing provider files; full baseline/after tests |
| FreeAI native format is exactly `openai-chat`; other formats 400 `unsupported_feature` with zero upstream calls | `docs/design/2026-12-30-14-31-freeai-provider-scenarios.md` | component and e2e negative tests |
| API key never in argv, environment, logs, docs, fixtures or upstream errors | `docs/design/2026-12-30-14-31-freeai-provider-security.md` | security/unit/e2e tests and changed-file secret scan |
| Model list with key uses live `GET /models`; without key or on failure keeps builtin/previously valid list | `docs/design/2026-12-30-14-31-freeai-provider-implementation-design.md`, `quality-design.md` | component and e2e catalog tests |
| Request/response mapping and headers follow `GatewaySpec` and gateway rules G1-G4 | `packages/provider-gateway/src/domain/gateway.ts`; `docs/reference/2026-10-12-15-35-gateway-provider-rules.md` | component and e2e conformance tests |
| No secrets or personal identifiers in committed artifacts | `AGENTS.md` section 5; redaction manifest | secret scan and docs lint |
| 100% E2E line/branch coverage, 100% unit+component mutation score, zero granularity gaps | `AGENTS.md` section 6; `scripts/gate/*` | `bun run verify`, mutation report, granularity report |
| Approved plan version is the only executed version | `AGENTS.md` section 3.2 | `shasum -a 256 -c` before every stage handoff |

## Selected artifacts and requirements

Selection method loaded: `coding-planning` skill. The table registers every selected artifact, its requirement and delivery location.

| Artifact/template | Requirement id or obligation | Result or proving instruction | Artifact location or not required |
|---|---|---|---|
| Decision record (`architecture-decisions`) | One accountable decision for the new provider and rejected alternatives | Decision identity, forces, alternatives, adopted rules, confirmation gate, reopened alternatives | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-decision-record.md` and its diagram |
| Product capability tree (`product-tree`) | Capability leaves, owners, acceptance boundaries and negative paths | All leaves listed with success/failure/recovery and scenario trace | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-product-tree.md` and its diagrams |
| Architecture tree and allocation tables (`architecture-tree`, `architecture-allocation`, `product-tree-directory-map`) | Exact nodes, paths, allowed dependency edges, domain purity and composition wiring | Node table, directory map, dependency rules and gates binding `bun run test:arch` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-architecture-tree.md` and its diagrams |
| Implementation design (`implementation-design`) | Before/after, boundaries, simplest algorithm, compatibility, rollout, test allocation, regression gates, negative requirements | Every row names observable result, preserved invariant and evidence | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-implementation-design.md` and its diagrams |
| Scenario specification (Given-When-Then, rules/acceptance criteria) | Positive and negative scenarios with data, oracles, isolation and cleanup | Named scenarios `S-FREEAI-*`; every negative path covered | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-scenarios.md` and its diagrams |
| Acceptance/quality design (`quality-design`) | Quality-attribute scenarios, test strategy, traceability matrix, e2e composition root, coverage/mutation scope, bound commands | Zero unanswered matrix cells; no broad excludes; explicit negative requirements | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-quality-design.md` and its diagrams |
| Tier test cases (`tier-tests`) | Unit, component, live and e2e cases with branch/oracle/teardown and per-case tier matrix | Four-tier plan including live dependency user-verification limit | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-tier-tests.md` and its diagrams |
| Mutation-killing cases | Authoritative mutation investigation with discrimination inputs, oracles, findings and confirmations | No survivor left without kill test; report fields and exact commands binding | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-mutation-cases.md` and its diagram |
| Trust boundary, privacy note and abuse-case register (`security`, `abuse-cases` register) | Threat model, assets, authority, attack paths, controls, privacy, abuse gates and negative tests | Vulnerable/fixed states and residual risks with verification scenarios | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-security.md` and its diagrams |
| Verifiable reference capture with claim extraction, checksum, freshness and replacement | Raw public captures, claim table, checksums, refresh/expiry and integrity gates | Capture files, checksum sidecars and claim extract; no raw digest inside capture | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-reference-capture.md` and its diagram; raw targets `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-openapi.json`, `...-freeai-llms-full.txt` and sidecars |
| Reader document (`project-readme`) | Primary reader, first successful result, prerequisites, navigation, maintenance map, fresh-reader gates | Existing README and references updated in place with evidence-backed commands | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-reader-document.md` and its diagrams; implementation in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/README.md` and reference docs |
| CLI contract (`cli`) | Invocation grammar, terminal policy, stdout/stderr/exit codes, side effects, conformance gates, negative requirements | Hidden prompt and existing login semantics bound to tests | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-cli-contract.md` and its diagrams |
| HTTP API conformance cases (`api-conformance-cases`) | Wire examples, variation matrix, required data/oracles, isolation, bindings and negative requirements | Upstream FreeAI capture and existing proxy contract compared row by row | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-api-conformance-cases.md` and its diagram; `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-api-openapi.yaml` |
| Contract compatibility cases (`contract-test-cases`) | Provider/consumer boundary versions, cutover, protocol obligations, observed consumers, reversal, acceptance and failure recovery | Additive provider compatibility and explicit unsupported combinations | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-contract-test-cases.md` and its diagram |
| Diagram set | Required diagram kinds for every document above plus this plan diagram | Each source exports SVG, embeds once and passes `box_check.py` | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-*.drawio`, their `.drawio.svg`, and this plan diagram |

### Selection and exclusions

| Skill | Selected? | Reason |
|---|---|---|
| `coding-planning` | Yes | Every request; drives artifact selection, plan, review and handoff |
| `coding-foundation` | Yes | New provider package, ports/adapters and composition capabilities |
| `coding-data` | Excluded | Reuses existing accounts file/store lock/atomic writer; no new schema, migration or reconciliation semantics |
| `coding-interfaces` | Yes | New HTTP/model wire contract, CLI login contract and consumer compatibility |
| `coding-experience` | Excluded | No UI, screen, visual token or accessibility surface |
| `coding-quality` | Yes | Four-tier tests, independent oracles, coverage and mutation proof |
| `coding-reliability` | Excluded | No new timeout/retry/failover design; uses existing gateway transport/cache and no rotation |
| `coding-operations` | Excluded | Local daemon, no deployment/runbook or release environment change; README reader guide covers operator setup |
| `coding-trust` | Yes | New API credential, local access boundary, secret redaction and abuse cases |
| `coding-knowledge` | Excluded | No standalone research/retrospective artifact beyond capture and reference design |
| `coding-diagrams` | Yes | Plan and design diagrams, exports and box checks |
| `coding-benchmark` | Excluded | No agent harness/skill/profile/session benchmark change |
| `plannotator` | Yes | Review rounds for design and plan before approval |
| `coding-reliability` reliability/performance, UI/UX, database migration, GraphQL, deployment | Excluded | No applicable use case; no new thresholds or measured capacity claim |

## Step contract and step ledger

Executor labels: **main** is the main session (approval, baseline, whole gate, integration, closure); **subagent** is a delegated worker under a step brief. A subagent brief carries the nine fields below plus boundaries: writable scope, untouched scope, own scratch subdirectory, gaps reported, no commit/push/release, and a final list of every created/changed/deleted path.

| Stage | Step | Outcome | Dependencies | Executor | Progress number |
|---|---|---|---|---|---|
| 1 | 1. Approval check and worktree creation | Bound plan digest verified and isolated worktree `feat-freeai-provider` exists | Plan approval | main | 1/10 |
| 1 | 2. Baseline and reference capture | Green baseline recorded and public FreeAI captures saved with checksum sidecars | Step 1 | main | 2/10 |
| 2 | 3. Draft specification tests and abstraction skeletons | Red tests and design-approved skeletons committed to worktree (uncommitted change set) | Step 2 | subagent | 3/10 |
| 2 | 4. Implement domain, adapters and builtin catalog | Unit/component behavior green; parser, spec, key login and catalog adapter proven | Step 3 | subagent | 4/10 |
| 3 | 5. Wire composition and gateway replay | FreeAI provider constructed and selectable in real daemon graph; replay e2e draft driveable | Step 4 | subagent | 5/10 |
| 3 | 6. Expose opencode/pi configurations and CLI login proof | Both client configs and hidden key login proven; focused e2e and component tests green | Step 5 | subagent | 6/10 |
| 4 | 7. Update documentation and evidence sync | README, AGENTS, reference docs, generated models reference, captures and diagrams synchronized | Step 6 | main | 7/10 |
| 5 | 8. Run full whole gate and final proof | Every whole-gate row, mutation, granularity, capture and diagram gate green | Step 7 | main | 8/10 |
| 5 | 9. Integration choice: merge or pull request | User chooses integration; change merged to main and pushed or PR opened per choice | Step 8 | main | 9/10 |
| 5 | 10. Cleanup residue, worktrees and session close | Worktree/branch/scratch removed or explicitly preserved; session record final | Step 9 | main | 10/10 |

### Stage 1 — FreeAI contract and baseline

#### Step 1 — Approval check and worktree creation (main)

| Field | Content |
|---|---|
| Title | Step 1 — Approval check and worktree creation (main) |
| Outcome | Only this approved plan version is executable; a clean isolated worktree exists at `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider` on branch `feat-freeai-provider`; no implementation has begun. |
| Exact inputs and dependencies | Approved plan `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md`; sidecar `.sha256`; base commit `d8abc6d8b8a74c36b1a33514dc3b47373a419de3`; session record; no user questions. |
| Writable scope | Git worktree metadata and directory `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider`; session record `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/sessions/ses_d9a4a978bffePcXS1fkzerdvlo.md`; scratch `/private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-30-14-31-freeai-provider-plan`. |
| Untouched scope | Production source, accounts, credentials, existing worktrees, existing plans, default branch content, external services. |
| Required gates (commands and expected results) | `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && shasum -a 256 -c docs/plans/2026-12-30-14-31-freeai-provider-plan.md.sha256` prints `...: OK`; `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && git worktree add worktrees/feat-freeai-provider -b feat-freeai-provider d8abc6d8b8a74c36b1a33514dc3b47373a419de3` exits 0; `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider && git status --porcelain` is empty. |
| Required proofs (tests, inspections, diffs) | Command output of digest `OK`; `git worktree list` shows exactly the new worktree; branch is not default branch; worktree base matches commit; session record records the new worktree and approval evidence. |
| Completion evidence | Digest output, worktree path, branch name and `git status --porcelain` empty output saved in session record; status updated 1/10. |
| Negative requirements and override notes | Stop immediately if digest is not `OK`, approval is missing/unbound, branch/path already exists or base commit differs; report blocked with evidence, never force-checkout or edit default branch. No design override in this step. |
| Handoff owner and next step | Main hands worktree and baseline command set to Step 2; no subagent brief yet. |

#### Step 2 — Baseline and public reference capture (main)

| Field | Content |
|---|---|
| Title | Step 2 — Baseline and reference capture (main) |
| Outcome | Baseline whole-gate result is recorded before any product change; raw public FreeAI documentation is captured at the two reference paths with sidecar checksums and claim extract, or blocked with evidence. |
| Exact inputs and dependencies | Step 1 worktree `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider`; public URLs `https://www.freeai.com/openapi.json` and `https://www.freeai.com/llms-full.txt`; existing `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/`; existing `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/scripts/gate/verify.ts`. |
| Writable scope | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-openapi.json`, its `.sha256`; `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-llms-full.txt`, its `.sha256`; `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-api.md` and its `.sha256`; baseline log in plan scratch; session record. |
| Untouched scope | All worktree source/test files; existing reference files; existing captures; credentials; live accounts; plan design documents except if capture contradicts them (then stop and report/amend before Step 3). |
| Required gates (commands and expected results) | In worktree run `bun install --frozen-lockfile --force` if `node_modules` is absent (expected exit 0), then `bun run verify` (expected exit 0 or documented pre-existing host-contention failure reproduced in isolation; baseline is recorded, not claimed green if failed); retrieve with `curl -fsSL -o <absolute target> <url>` (expected exit 0) and `shasum -a 256 <raw file> > <raw file>.sha256` (exit 0); `shasum -a 256 -c <sidecar>` for both raw captures and the claim extract prints `OK`; `bun run lint:docs` from worktree exits 0; diagram gate for all new design diagram files prints `ok` and count 1/`test -e` checks exit 0. |
| Required proofs (tests, inspections, diffs) | Exact baseline gate log saved; HTTP status/size/SHA-256 of each capture recorded in reference claim extract; current OpenAPI version header/title inspected; negative capture integrity test in plan scratch alters a copy, proves `shasum -c` nonzero, and leaves authoritative files unchanged; compare capture claims with design reference-capture table and report any mismatch to main. |
| Completion evidence | Absolute capture paths, sidecar verification outputs, baseline log path and result, mismatch report (if any), session record status 2/10. |
| Negative requirements and override notes | If retrieval fails/blocks or returns a different version/missing expected endpoints, stop Step 2 and report blocked/unverified; do not write claims from memory. Do not commit or edit sources. If baseline fails for host contention, reproduce failing file in isolation and record evidence; do not waive a real regression. No design override without online plan amendment. |
| Handoff owner and next step | Main hands verified capture paths and baseline evidence to Step 3 subagent brief. |

### Stage 2 — Test-first FreeAI package

#### Step 3 — Draft FreeAI specification tests and approved abstraction skeletons (subagent)

| Field | Content |
|---|---|
| Title | Step 3 — Draft FreeAI specification tests and approved abstraction skeletons (subagent) |
| Outcome | The new `packages/provider-freeai` package has only design-approved type/signature skeletons and complete drafted unit/component and draft proxy e2e tests with independent oracles; tests have recorded red evidence before behavior; skeletons typecheck without implementing production behavior. |
| Exact inputs and dependencies | Steps 1–2; design docs `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-{architecture-tree,implementation-design,scenarios,quality-design,tier-tests,mutation-cases,security,api-conformance-cases,cli-contract}.md`; captures in Step 2; worktree path; package conventions from `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/provider-cheaper-inference/src/` and `packages/provider-gateway/src/`; test support `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/tests/support/e2e/upstreams.ts`. |
| Writable scope | New files under `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/packages/provider-freeai/`; new draft test files under `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/packages/provider-freeai/tests/{unit,component,live,e2e}/`; new draft e2e file `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/apps/proxy/tests/e2e/freeai.test.ts`; package manifest/workspace declaration files required for the new workspace; the single expected workspace-list row in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/tests/arch/architecture.test.ts` adding `@accounts-proxy/provider-freeai` (Amendment 01); its own scratch subdir; session log handback only (no session record edits). |
| Untouched scope | Existing providers except no edits at all; shared gateway implementation; `packages/core/src` (provider identity and reference map are Step 4/5); `apps/proxy/src`; existing tests except the single expected workspace-list row in `tests/arch/architecture.test.ts` named in Amendment 01; docs; accounts; credentials; live state. |
| Required gates (commands and expected results) | From worktree: `bun run typecheck` exits 0 on skeletons; `bun run test:arch` exits 0 after workspace declaration and the Amendment 01 expected-list row update; focused unit/component candidate test run exits nonzero with the intended red assertions (recorded as red evidence, not pass); `bun test apps/proxy/tests/e2e/freeai.test.ts` exits nonzero for missing implementation (draft red; do not skip/delete); `bun run lint:docs` exits 0. |
| Required proofs (tests, inspections, diffs) | Diff shows only skeletons/tests/manifest; unit/component/e2e tests cover every `S-FREEAI-*` scenario and negative case named in scenarios/quality matrices; expected values are literal or from capture, never computed by production parser; red output saved to scratch; no skipped tests; explicit list of all created/changed/deleted paths returned to main. |
| Completion evidence | Red evidence log, typecheck/arch output, test inventory with scenario tags and file paths, skeleton file list, session record status 3/10 after main verifies diff. |
| Negative requirements and override notes | No behavior implementation before tests; no production fake path in e2e; no tests weakened/skipped to pass; no secret or live key; no docs edits; no commits/push. If a scenario cannot be expressed by existing test seams, stop and report gap; design change requires online amendment. |
| Handoff owner and next step | Subagent returns to main; main verifies diff/red evidence then briefs Step 4 subagent with package paths and red oracle paths. |

#### Step 4 — Implement FreeAI domain, adapters and builtin catalog (subagent)

| Field | Content |
|---|---|
| Title | Step 4 — Implement FreeAI domain, adapters and builtin catalog (subagent) |
| Outcome | `FreeAiSpec`, `FreeAiBuiltin`, `parseModels`, `FreeAiCatalogSource` and `FreeAiKeyLogin` implement the approved spec; unit and component tests for the package are green with independent oracles; every covered behavior maps to a mutation-kill test. |
| Exact inputs and dependencies | Step 3 skeletons and red tests; captures and claim extract; design docs; shared `GatewaySpec`, `GatewayKeyLogin`, `GatewayCatalogSourcePort`, `HttpTransportPort`, `ProviderAuthRequiredError`; worktree path. |
| Writable scope | Production files under `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/packages/provider-freeai/src/domain/{freeai.ts,builtin-models.ts}` and `.../src/adapters/outbound/freeai-adapters.ts`; tests under `packages/provider-freeai/tests/`; package manifest; own scratch subdir. |
| Untouched scope | `packages/provider-gateway/**`; `packages/core/**`; `apps/proxy/src/**`; e2e production path; docs; existing providers; credentials; live state. |
| Required gates (commands and expected results) | From worktree: `bun run typecheck` exits 0; `bun run test:arch` exits 0; `bun test packages/provider-freeai/tests/unit packages/provider-freeai/tests/component` exits 0 with all drafted unit/component cases passing; `bun scripts/gate/run-tests.ts coverage` (or `bun run coverage`) exits 0 with 100% lines/statements/functions/branches for the new package sources and every new file loaded; focused mutation `bun scripts/gate/mutation.ts --files packages/provider-freeai/src/domain/freeai.ts,packages/provider-freeai/src/domain/builtin-models.ts,packages/provider-freeai/src/adapters/outbound/freeai-adapters.ts` exits 0 with score 100%, survived 0, no coverage 0; `bun run lint:docs` exits 0. |
| Required proofs (tests, inspections, diffs) | Unit tests prove parser filtering, type/optional field rules, format only `openai-chat`, builtin model shape and spec header/path constants; component tests prove key check status handling, Bearer header, live catalog success/non-200/malformed fallback and no-key static catalog; mutation report has zero survivors; any `# pragma: no mutate` marker states operator and equivalence proof. |
| Completion evidence | Focused test/coverage/mutation outputs, changed file list, session record status 4/10 after main verifies gates/diff. |
| Negative requirements and override notes | No client config, core provider identity, composition or docs yet; no modifying shared gateway behavior unless a failing test proves provider-agnostic defect and main approves plan amendment; no silent retries/rotation; no key in logs/errors; no commits/push. |
| Handoff owner and next step | Subagent returns to main; main verifies gates and briefs Step 5. |

### Stage 3 — Composition, clients and provider proof

#### Step 5 — Wire composition, core provider and gateway replay (subagent)

| Field | Content |
|---|---|
| Title | Step 5 — Wire composition, core provider and gateway replay (subagent) |
| Outcome | `freeai` is a real provider id in the proxy composition root and model catalog; daemon starts with FreeAI enabled; replay e2e fixtures drive real daemon requests and provider behavior; core and gateway unit/component tests are green. |
| Exact inputs and dependencies | Step 4 green package; design implementation/architecture/decisions/scenarios/API conformance; existing `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/src/composition/container.ts`; `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/core/src/domain/models.ts`; `model-details.ts`; `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/tests/support/e2e/upstreams.ts`; existing gateway e2e patterns and `GATEWAYS` seam; draft `apps/proxy/tests/e2e/freeai.test.ts`. |
| Writable scope | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/packages/core/src/domain/models.ts`; `model-details.ts`; `client-connection.ts`; `apps/proxy/src/composition/container.ts`; `apps/proxy/package.json` and workspace manifests/lockfile if dependency declaration requires (prefer minimal declaration; lockfile only if necessary and record); `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/tests/support/e2e/upstreams.ts`; `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/apps/proxy/tests/e2e/freeai.test.ts`; `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/apps/proxy/tests/component/freeai.test.ts` and `packages/dialect-opencode/tests/unit/opencode-config-codec.test.ts` (Amendment 02 scope corrections); focused core unit/component tests; the minimal `docs-in-step` reference updates in `config/proxy.example.yaml`, `docs/reference/2026-10-17-19-26-{providers.md,models.md,format-fields.md,proxy-api.md,proxy-openapi.json}` adding `freeai` (Amendment 02); own scratch subdir. |
| Untouched scope | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/packages/provider-gateway/**`; existing provider packages; existing e2e fixtures/captures except additive FreeAI replay namespace; dialect codecs (Step 6); full README/AGENTS/architecture/generated models reference/diagrams docs (Step 7); live accounts; credentials; default branch. |
| Required gates (commands and expected results) | From worktree: `bun run typecheck` exits 0; `bun run test:arch` exits 0; `bun run coverage` exits 0 with 100% unit+component+arch and all source loaded; `bun test apps/proxy/tests/e2e/freeai.test.ts` exits 0 for daemon login/catalog/chat/stream/negative/unsupported-format/upstream-error scenarios; `bun run lint:docs` exits 0. |
| Required proofs (tests, inspections, diffs) | Diff shows provider id, composition spec/source/login/catalog/provider wiring and replay handlers; real daemon trajectory proves Bearer auth, exact `/chat/completions` request body model replacement, x-request-id/retry-after forwarding, unsupported formats 400 with zero upstream calls, 401/403/413/429/502/503/504 and late SSE error fidelity; no fixed key in committed capture, only synthetic key; each provider request is recorded in replay expected counts. |
| Completion evidence | Gate outputs, e2e log path (scratch), changed paths, mutation focused list for changed files recorded for Step 8, session status 5/10. |
| Negative requirements and override notes | Do not alter shared `GatewayProvider` semantics to pass; do not add automatic retries/rotation; do not read env/argv key; do not touch existing provider entries; if model-list live fetch would call real host in tests, fix seam to origin only and stop if any real network leak appears; no commit/push. |
| Handoff owner and next step | Main verifies gates; briefs Step 6 for client config and CLI login proof plus dialect tests. |

#### Step 6 — Expose opencode and pi configurations and CLI login proof (subagent)

| Field | Content |
|---|---|
| Title | Step 6 — Expose opencode and pi configurations and CLI login proof (subagent) |
| Outcome | Enabled FreeAI models appear under `ap-freeai` in opencode and pi configuration outputs with correct API/base URL; disabled/unavailable provider omitted; `login freeai` hidden-prompt flow and help/exit-code contracts pass; focused client/CLI and e2e tests are green. |
| Exact inputs and dependencies | Step 5 composition; reader-document, cli-contract, contract-test-cases, scenarios, tier-tests; existing `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/dialect-opencode/src/adapters/inbound/opencode-config.ts`; `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/packages/dialect-pi/src/adapters/inbound/pi-config.ts`; existing CLI tree and login tests; draft e2e file. |
| Writable scope | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/packages/provider-freeai/tests/component/`; focused dialect unit/component/e2e tests for FreeAI; `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider/apps/proxy/tests/e2e/freeai.test.ts`; CLI help/provider-list tests and any provider-agnostic client codec code only if a failing test proves required; own scratch subdir. |
| Untouched scope | Existing client codec outputs for existing providers; shared CLI behavior outside login provider list; docs (Step 7); core provider identities except no change if Step 5 sufficient; accounts/live state; default branch. |
| Required gates (commands and expected results) | From worktree: `bun run typecheck` exits 0; `bun run test:arch` exits 0; `bun test packages/provider-freeai/tests/component packages/dialect-opencode/tests packages/dialect-pi/tests` (plus exact existing CLI test paths discovered) exits 0; `bun test apps/proxy/tests/e2e/freeai.test.ts` exits 0; `bun run coverage` exits 0 with 100% unit/component/arch and all changed files loaded; `bun run lint:docs` exits 0. |
| Required proofs (tests, inspections, diffs) | Config assertions prove `ap-freeai` entry, base URL convention (proxy `/freeai` route or shared gateway base path as actual code), `openai-chat` API on every model, model ids/context limits from catalog, disabled and unavailable omission; CLI tests prove hidden prompt does not echo key, valid key stores one account exit 0, missing/invalid/refused key exit 1 with redacted error and zero writes, `--help` exit 0, unknown flag exit 2, no key in argv/env; e2e proves login and model listing without real network. |
| Completion evidence | Test/coverage outputs, help output, config snapshots, changed paths, session status 6/10. |
| Negative requirements and override notes | No key in test output; no provider-specific hardcode in dialect codecs if existing generic provider list suffices; no existing provider config regression; no docs edits; no commit/push; if client config cannot represent FreeAI without codec change, stop and amend design/plan before broad change. |
| Handoff owner and next step | Main verifies all gates and collects changed source list for mutation whole-scope Step 8; hands to Step 7 main docs update. |

### Stage 4 — Documentation and evidence sync

#### Step 7 — Update README, AGENTS, references, generated models and diagrams (main)

| Field | Content |
|---|---|
| Title | Step 7 — Update documentation and evidence sync (main) |
| Outcome | Every document that states provider count, matrix, setup, commands, routes, formats, headers or models is updated in exact sync with the implementation; README embeds a current architecture diagram showing the proxy, how it works and all nine providers; diagrams and generated references verify; no stale counts remain. |
| Exact inputs and dependencies | Step 6 verified implementation and tests; capture claim extract `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-api.md`; reader-document design; existing `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/README.md`, `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/AGENTS.md`, `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/architecture.md`, `docs/decisions.md`, `docs/architecture.drawio`; reference documents `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-10-17-19-26-{proxy-api.md,proxy-openapi.json,providers.md,format-fields.md,models.md,client-setup.md}` (the minimal `freeai` rows added in Step 5 under Amendment 02 are expanded here); generator `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/scripts/docs/models-reference.ts`; docs-in-step tests. |
| Writable scope | All files named above plus new `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-api.md` and `.sha256`; existing `docs/architecture.drawio` and its exported `docs/architecture.drawio.svg`; a new README diagram source and export under `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/` (e.g. `docs/architecture-overview.drawio` and `.drawio.svg`) embedded in `README.md`; docs lint fixes only in affected docs; session record; docs stay in main session working directory, not a worktree per AGENTS section 7.1. |
| Untouched scope | Source code outside docs; existing captures; existing reference files not affected by provider count/routes; plan/design history; user's live config/accounts; default branch git state until Step 9. |
| Required gates (commands and expected results) | `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && bun run lint:docs` exits 0 with `PASS`; `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && bun test apps/proxy/tests/unit/docs-in-step.test.ts` exits 0; `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && bun scripts/docs/models-reference.ts` regenerates `docs/reference/2026-10-17-19-26-models.md` and a second run/diff proves equality (expected exit 0/no diff); `shasum -a 256 -c` for reference capture and claim extract sidecars prints `OK`; diagram gate for every file in the plan and changed design document Diagrams tables passes `test svg -nt drawio` and grep count 1, `test -e` linked SVG checks exit 0, and `python3 /Users/mavasbel/.config/opencode/skills/coding-diagrams/scripts/box_check.py <file>` prints `ok`; docs test `bun test apps/proxy/tests/e2e/docs.test.ts` exits 0. |
| Required proofs (tests, inspections, diffs) | Provider counts updated everywhere (`8` where before seven; matrix has FreeAI row/column consistent across README and `docs/architecture.drawio`); README embeds a diagram showing the local proxy, request flow (how it works) and all nine providers including FreeAI, with its source and `.drawio.svg` export fresh, content=1 and box_check `ok`; README has first-success steps, hidden login, config enable example, native-only limitation, troubleshooting and reference links; AGENTS architecture/gateway laws mention FreeAI accurately; architecture/decisions have additive decision summary; proxy API/OpenAPI and format/model/client references match code; generated models reference equals fresh generation; no secret/personal data; all changed paths listed. |
| Completion evidence | Docs lint output, docs-in-step/docs e2e output, models reference equality output, checksum and diagram gate output, changed path list, session status 7/10. |
| Negative requirements and override notes | Do not mark live FreeAI call verified; do not claim unsupported formats; do not include real key or private data; do not hand-edit generated reference against generator; do not skip failing docs test; if existing doc test reveals unrelated pre-existing failure, report as blocker and do not modify unrelated code without amendment. |
| Handoff owner and next step | Main freezes change set for Step 8; binds exact changed source file list into the mutation command and confirms no unapproved changes. |

### Stage 5 — Whole gate, integration and closure

#### Step 8 — Run full whole gate and final proof (main)

| Field | Content |
|---|---|
| Title | Step 8 — Run full whole gate and final proof (main) |
| Outcome | The complete change passes every whole-gate row, mutation score 100%, coverage 100%, granularity with zero gaps, docs and diagram gates, capture integrity, and final review evidence; if any row fails, session records blocked evidence and no integration occurs. |
| Exact inputs and dependencies | Steps 1–7 complete; all changed files verified; scratch path; session record; base commit; approved plan version. |
| Writable scope | Plan scratch logs only; session record status/evidence; no production source changes during gate (any fix requires returning to its step and rerunning affected gates). |
| Untouched scope | All source/docs during read-only gate; user accounts/live config; existing worktrees; default branch. |
| Required gates (commands and expected results) | From `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider`: `bun run typecheck` (exit 0); `bun run test:arch` (exit 0); `bun run coverage` (exit 0, 100% unit+component+arch, complete); `bun run test:e2e` (exit 0, 100% E2E coverage, all suites); `bun run coverage:merged` (exit 0, 100% merged); `bun scripts/gate/mutation.ts --files packages/provider-freeai/src/domain/freeai.ts,packages/provider-freeai/src/domain/builtin-models.ts,packages/provider-freeai/src/adapters/outbound/freeai-adapters.ts,packages/core/src/domain/models.ts,packages/core/src/domain/model-details.ts,packages/core/src/domain/client-connection.ts,apps/proxy/src/composition/container.ts,apps/proxy/src/adapters/inbound/cli/commands/login-command.ts --tier unit --jobs 3 --report /private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-30-14-31-freeai-provider-plan/step8/mutation.json --cache /private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-30-14-31-freeai-provider-plan/step8/mutation-cache` (exit 0, score 100%, survived 0, no coverage 0; the list covers every changed runtime source file found by `git status --porcelain`); `bun scripts/gate/granularity-report.ts` (exit 0, missing 0, duplicates 0, orphan 0); `bun run verify` (exit 0, all rows pass; verify includes typecheck, coverage, build, e2e, merged, docs lint); `bun run lint:docs` (exit 0); `bun test apps/proxy/tests/unit/docs-in-step.test.ts` (exit 0); `bun test apps/proxy/tests/e2e/docs.test.ts` (exit 0); capture sidecar `shasum -a 256 -c` both raw captures and claim extract prints `OK`; diagram gate loop on all `docs/design/2026-12-30-14-31-freeai-provider-*.drawio` and `docs/design/2026-12-30-14-31-freeai-provider-plan.drawio` prints `ok` for each, count 1, side-by-side link checks exit 0; `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && git diff --check` exits 0 and secret scan of changed/created files finds 0 real key/personal identifiers. |
| Required proofs (tests, inspections, diffs) | Full gate log saved; exact outputs of baseline vs final; e2e total tests and coverage; mutation report fields count/killed/timeout/survived/no coverage; granularity report; diagram box check; capture checksums; docs-in-step output; changed-file inventory equals approved writable scopes; live FreeAI vendor round-trip explicitly labelled not verified unless user provided a key and separate live proof was performed outside this gate. |
| Completion evidence | All gate outputs and final change inventory recorded in session record; status 8/10; if failed record failure count and blocker with exact log line and do not proceed to Step 9. |
| Negative requirements and override notes | Never skip/delete/weaken tests, mark missing live proof as passed, run mutation over empty/merged tier scope, claim 100% when files never loaded count 0, ignore docs lint failure, or integrate with red gate. If gate cannot be green, stop and report blocked property and missing evidence; use online amendment for design/test/gate changes. |
| Handoff owner and next step | Main presents final gate evidence and asks user for Step 9 integration choice only after green. |

#### Step 9 — Integration choice: merge or pull request (main)

| Field | Content |
|---|---|
| Title | Step 9 — Integration choice: merge or pull request (main) |
| Outcome | The approved integrated change reaches main by the user's chosen path (merge, then push, or pull request), with no duplicated commits, no force-push to shared main, and exact changed path/commit record. |
| Exact inputs and dependencies | Step 8 green gate; approved plan; user's explicit integration choice: merge into main and push (recorded from session request "when everything is complete merge into main and push", Amendment 03); clean worktree; main branch current state; credentials already available; no live external writes beyond git push chosen by user. |
| Writable scope | Git branch/worktree commit and merge state in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`; remote `origin/main` only if user chooses push; plan scratch/log; session record. |
| Untouched scope | Existing unrelated main commits/files; remote branches/tags; other worktrees; production accounts/config; no publish beyond chosen merge/push/PR. |
| Required gates (commands and expected results) | In worktree: `git status --porcelain` empty; commit with message `feat(freeai): add the FreeAI provider` exits 0; user-chosen merge: from main repo `git merge --ff-only feat-freeai-provider` (or reviewed merge if main advanced with conflict resolution recorded) exits 0; `git push origin main` exits 0; then `git rev-parse HEAD` equals `git rev-parse origin/main`; PR choice: `git push -u origin feat-freeai-provider` exits 0 and `gh pr create` returns URL (exit 0); no gate re-run until merged result is checked. |
| Required proofs (tests, inspections, diffs) | `git log --oneline -1`, `git show --stat --oneline HEAD`, `git status --short` clean, remote SHA equality for push; PR URL and state; exact files included; no extra untracked scratch; user approval source recorded for merge vs PR choice. |
| Completion evidence | Commit SHA, remote/PR URL, status clean output, session record status 9/10. |
| Negative requirements and override notes | Never work directly on default branch before approval; never force-push; never merge with failing gate or unbound digest; never push secrets/personal data; if push rejected, stop and report with command output and recovery options instead of force push. |
| Handoff owner and next step | Main hands merged/PR result to Step 10 cleanup and session close. |

#### Step 10 — Cleanup residue, worktrees and session close (main)

| Field | Content |
|---|---|
| Title | Step 10 — Cleanup residue, worktrees and session close (main) |
| Outcome | Residue and temporary worktree/branch/scratch are removed by explicit absolute path with `test ! -e` proof; deliverables and retained items remain; session record finalized with final gate result, changed paths, retained list and open/unverified items. |
| Exact inputs and dependencies | Step 9 result; approved plan; list of created/changed/deleted paths from all step handoffs; session record; worktree path `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider`; scratch path; user's merge/PR choice. |
| Writable scope | Worktree/branch metadata and directory, plan scratch path, session record, any named temporary/cache files created by this work; do not delete pre-existing files except the session scratch directory and an approved draft plan under `~/.opencode/plan/` whose approved copy exists. |
| Untouched scope | Pre-existing files outside exceptions, existing captures/design/plans, user accounts/config, other worktrees/branches, remote PR branch until user explicitly discards it, production state. |
| Required gates (commands and expected results) | `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && git worktree remove worktrees/feat-freeai-provider` exits 0 (only if merged; for PR choice keep worktree/branch until user says discard and record it as retained); `git branch -d feat-freeai-provider` exits 0 after merge; `test ! -e <absolute worktree path>` exits 0; explicit `test ! -e <each residue path>` exits 0; `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && git status --short` shows only intended untracked session records retained by owner rule; `git worktree list` shows no stale worktree; session record final Status block present. |
| Required proofs (tests, inspections, diffs) | `test ! -e` outputs 0 for each removed residue path; `stat -f '%SB %Sm' <path>` for any pre-existing uncertain path reported not deleted; final changed path list matches git diff/show; Retained table lists any kept path/reason; open live-key verification and PR status stated. |
| Completion evidence | Removal commands/outputs, retained paths with reasons, final `git status`, final `git log`, session record status 10/10 with final gate result. |
| Negative requirements and override notes | Never delete by glob; never delete pre-existing files or unprovable-origin paths; report `stat` instead; never delete unmerged PR branch or worktree silently; never lose evidence of unverified live path; no commit/push during cleanup. |
| Handoff owner and next step | Main returns final summary to user with what changed, what was verified, what remains unverified/open, and retained paths. |

## Whole gate table

Baseline and final rows run from the worktree after Step 1; docs rows may run from main working directory where docs live. Each row's oracle is exit 0 plus exact text/expected counts noted below; evidence logs go in plan scratch and session record.

| # | Check | Exact command and working directory | Oracle expected output / count | Runs at |
|---|---|---|---|---|
| 1 | Approval digest | `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && shasum -a 256 -c docs/plans/2026-12-30-14-31-freeai-provider-plan.md.sha256` | exit 0; `...: OK` | every stage handoff and before integration |
| 2 | Typecheck | `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-freeai-provider && bun run typecheck` | exit 0; no TS errors | baseline, Steps 4–8 |
| 3 | Architecture gate | same worktree: `bun run test:arch` | exit 0; all architecture tests pass | baseline, Steps 4–8 |
| 4 | Unit/component/arch coverage | same worktree: `bun run coverage` | exit 0; 100% lines/statements/functions/branches; every runtime source file loaded | baseline, Steps 4–8 |
| 5 | Build | same worktree: `bun run build` (or exact build row script in `scripts/gate/verify.ts`; bind before run) | exit 0; bundle artifact produced | Step 8 |
| 6 | E2E coverage/tests | same worktree: `bun run test:e2e` | exit 0; 100% line/branch E2E coverage; all suites and negatives pass | baseline, Step 8 (feature draft red in Step 3, green Step 5–6) |
| 7 | Merged coverage | same worktree: `bun run coverage:merged` | exit 0; 100% merged lines/statements/functions/branches | Step 8 |
| 8 | Mutation whole scope | same worktree: `bun scripts/gate/mutation.ts --files packages/provider-freeai/src/domain/freeai.ts,packages/provider-freeai/src/domain/builtin-models.ts,packages/provider-freeai/src/adapters/outbound/freeai-adapters.ts,packages/core/src/domain/models.ts,packages/core/src/domain/model-details.ts,packages/core/src/domain/client-connection.ts,apps/proxy/src/composition/container.ts,apps/proxy/src/adapters/inbound/cli/commands/login-command.ts --tier unit --jobs 3 --report /private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-30-14-31-freeai-provider-plan/step8/mutation.json --cache /private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-30-14-31-freeai-provider-plan/step8/mutation-cache` | exit 0; score 100.00%; survived 0; no coverage 0; killed+timeout total >0 | Steps 4, 8 |
| 9 | Whole verify | same worktree: `bun run verify` | exit 0; all verify stages pass (typecheck, coverage, build, e2e, merged, docs lint) | baseline, Step 8 |
| 10 | Docs lint | `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` (or worktree if docs copied; authoritative docs main): `bun run lint:docs` | exit 0; `PASS`; zero broken links/fragments | Steps 2, 7, 8 |
| 11 | Docs-in-step unit | worktree/main docs tree: `bun test apps/proxy/tests/unit/docs-in-step.test.ts` | exit 0; all assertions pass | Step 8 |
| 12 | Docs e2e | worktree: `bun test apps/proxy/tests/e2e/docs.test.ts` | exit 0; all OpenAPI operations match daemon | Step 8 |
| 13 | Granularity report | worktree: `bun scripts/gate/granularity-report.ts` | exit 0; missing 0; duplicates 0; orphan 0; scenario counts match source | Step 8 |
| 14 | Generated models reference | main docs: `bun scripts/docs/models-reference.ts` then `git diff --exit-code docs/reference/2026-10-17-19-26-models.md` | exit 0; no diff after generation (or exact expected regenerated content matches committed) | Step 7 |
| 15 | Capture checksum | `shasum -a 256 -c /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-openapi.json.sha256` and same for `...-freeai-llms-full.txt.sha256` and claim extract | exit 0; each prints `OK` | Step 2, 7, 8 |
| 16 | Diagram gate | for each file in plan and changed design Diagrams tables: `test <file>.drawio.svg -nt <file>.drawio`; `grep -c '<svg[^<>]*content=' <file>.drawio.svg`; linked `test -e`; `python3 /Users/mavasbel/.config/opencode/skills/coding-diagrams/scripts/box_check.py <file>.drawio` (run in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design`) | first exits 0; grep prints `1`; each linked test exits 0; box_check prints `ok` for every diagram | Step 2, 7, 8 |
| 17 | Secret/personal-data scan | `cd /Users/mavasbel/Dev/repos/devtools/accounts-proxy && git diff --check && ! grep -RIn --exclude-dir=.git -E 'Bearer [A-Za-z0-9._-]{20,}|sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|api[_-]?key["'"'"']?[:=][[:space:]]*["'"'"']?[A-Za-z0-9._-]{20,}' docs/design/2026-12-30-14-31-freeai-* docs/reference/2026-12-30-14-31-freeai-* && ! grep -RIn --exclude-dir=.git 'freeai-test-key' docs/reference/2026-12-30-14-31-freeai-*` plus inspect changed files list | exit 0; zero real key/private data; the synthetic fixed test key remains permitted in design prose and test sources but never in committed captures | Step 8 |
| 18 | Live vendor proof (owner-supplied key only) | Not run in repository gates: user runs with real key in isolated temp config and records sanitized status/ids per CLI/README; without user key mark `blocked/unverified`, never claim pass | success ids/status recorded only by user; no key output | after implementation if user chooses; not a repository gate |

## Test-first ledger

| Stage | Behavior to specify | Independent oracle | Drafted test location | Red evidence | Green evidence | Final proof |
|---|---|---|---|---|---|---|
| 2 | Parser, builtin list, FreeAI spec constants and adapter key/catalog behavior | Literal capture-derived model JSON, expected constants, literal header/path expectations, no production parser used to build expected values | `packages/provider-freeai/tests/unit`, `packages/provider-freeai/tests/component` | Step 3 focused tests fail against skeletons (recorded) | Step 4 focused unit/component pass; coverage 100% new package; mutation 100% changed package files | Step 8 whole coverage and mutation whole list |
| 2/3 | Real daemon login, catalog, native JSON/SSE chat, format refusal, upstream errors, client configs | Capture claims, existing gateway contract, literal status/header/body/SSE expectations, independent config JSON expected | `apps/proxy/tests/e2e/freeai.test.ts`, dialect/CLI tests | Step 3 e2e draft fails because provider absent (recorded) | Steps 5–6 focused e2e pass | Step 8 full e2e and verify |
| 4 | Docs commands/routes/providers sync | Code symbols/routes and fresh model generator output; capture claim extract | docs-in-step unit, docs e2e, `lint:docs` | Step 5 `docs-in-step` fails on missing `freeai` reference rows (Amendment 02); record baseline docs failure | Step 5 minimal `docs-in-step` rows pass; Step 7 full docs gates pass | Step 8 full verify includes docs lint and e2e |

E2E scenarios are drafted before implementation in Step 3 and executed through the real composition root last in Step 8 (focused green checkpoints earlier are development proofs, not the final gate). No test is deleted, skipped or weakened to pass.

## Required diagrams

The plan has exactly one embedded plan diagram above (`2026-12-30-14-31-freeai-provider-plan.drawio`) showing five stages, ten steps and each executor. Design documents listed in Selected artifacts each embed their own required diagrams and Diagrams tables; the plan delivery includes their exports and box checks. Plan diagram is never split/zoomed and has five stage boxes (≤7).

## Drafts, review rounds and approval evidence

- Plannotator review rounds for the design set and this plan are run before approval; each round has a session URL and a decision (`approved`, `annotated`, `dismissed`). Until approved, no implementation row may run except authorized discovery/capture already bounded by this plan.
- The approval evidence is the digest verification `shasum -a 256 -c /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md.sha256` printing `OK` plus the session record's named approval source/decision. Any change after approval updates this plan or affected artifacts, rebinds the digest and records a new approval without switching profiles.
- The plan's selected skills are listed in Selection and exclusions; the handoff to the builder records those selected skills, the approved digest and open blockers (currently: live FreeAI key verification is user-only/unverified).

## Amendment 01 — Architecture workspace-list expectation (2026-12-30)

### Change request

| Requested change | Affected requirement | Affected scenario | Affected gate | Classification |
|---|---|---|---|---|
| Allow Step 3 to add `@accounts-proxy/provider-freeai` to the exact expected workspace-name list in `tests/arch/architecture.test.ts` (line 207), without changing alias checks or any other existing test | Plan Step 3 test-first skeleton scope and architecture gate | None; gate self-test expectation only | `bun run test:arch` exit 0 after declaring the new workspace | Editorial plan correction; no behavior, scenario, threshold or gate weakened |

### Replanning rule

1. Pause Step 3 at its safe state after the subagent report; the seven existing architecture tests and all alias checks remain unchanged except the exact workspace-name expectation.
2. Update Step 3 Writable scope and Untouched scope above to permit only that one expected-list row; keep all other existing tests untouched.
3. Rebind the plan digest and record the user's explicit approval in this session.
4. Resume Step 3 verification with the new row, then proceed to Step 4.

### Digest proof

| Plan path | Digest command | Verification output | Approval source |
|---|---|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` | `shasum -a 256 /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md > /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md.sha256`, then `shasum -a 256 -c ...` | exit 0; `OK` (recorded in session record) | Explicit user approval in session `ses_d9a4a978bffePcXS1fkzerdvlo`: "Approve amendment (Recommended)" for adding only the `@accounts-proxy/provider-freeai` expected-list row |

Changed artifacts: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` and its `.sha256`; session record. Stale approval: prior digest `71f5bf7d7022fa183299ce23fa03bfabeb13d6c99b95ebda982f8a52620dc939`. Dependent steps: Step 3 (resumed), subsequent Steps 4–8 inherit the declared workspace list. Resumed step/progress: Step 3 after Amendment 01, progress 2/10 until Step 3 green.

## Amendment 02 — Step 5 docs-in-step scope and test-file corrections (2026-12-30)

### Change request

| Requested change | Affected requirement | Affected scenario | Affected gate | Classification |
|---|---|---|---|---|
| Move the minimal `freeai` reference-doc rows required by `apps/proxy/tests/unit/docs-in-step.test.ts` into Step 5 (`config/proxy.example.yaml`, `providers.md`, `models.md`, `format-fields.md`, `proxy-api.md`, `proxy-openapi.json`), leaving full README/AGENTS/architecture/diagrams and generated model reference in Step 7 | Step 5 writable/untouched scope and Step 7 inputs | None | `bun run coverage` in Step 5 can exit 0 without excluding `docs-in-step.test.ts`; no gate weakened | Plan sequencing correction |
| Record the two test files already changed by the Step 5 subagent as in scope: `apps/proxy/tests/component/freeai.test.ts` (composition proof) and `packages/dialect-opencode/tests/unit/opencode-config-codec.test.ts` (display-name count 8 → 9 for the new provider) | Step 5 writable scope | None | `bun run coverage` / `bun run typecheck` keep existing tests aligned with the 9-provider identity table | Scope correction; existing assertions strengthened, not weakened |
| Add `packages/core/src/domain/client-connection.ts` to Step 5 writable scope (display name `FreeAI`) | Step 5 writable scope | None | Core identity/display tests and docs-in-step provider names | Scope correction |

### Replanning rule

1. Pause Step 5 at its safe state after the subagent report; keep all already-written Step 5 code and tests.
2. Expand Step 5's writable scope with the minimal reference rows and the three named files; keep Step 7 for full documentation, generated model reference and diagram synchronization.
3. Rebind the plan digest and record the user's explicit approval in this session.
4. Resume Step 5 with only the minimal docs edits, then re-run `bun run coverage` and record Step 5 green before Step 6.

### Digest proof

| Plan path | Digest command | Verification output | Approval source |
|---|---|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` | `shasum -a 256 /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md > /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md.sha256`, then `shasum -a 256 -c ...` | exit 0; `OK` (recorded in session record) | Explicit user approval in session `ses_d9a4a978bffePcXS1fkzerdvlo`: "Approve amendment (Recommended)" for moving minimal docs-in-step reference updates into Step 5 and recording the test scope corrections |

Changed artifacts: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` and its `.sha256`; session record. Stale approval: prior digest `7e4d2436c4d41f9eb3dcde58f49a51245c21a5e31965eb73a56f6d04cc4adfea`. Dependent steps: Step 5 (resumed) uses the minimal docs rows; Step 7 completes full docs sync; Steps 6–8 unaffected. Resumed step/progress: Step 5 after Amendment 02, progress 4/10 until Step 5 green.

## Amendment 03 — README architecture diagram and integration authorization (2026-12-30)

### Change request

| Requested change | Affected requirement | Affected scenario | Affected gate | Classification |
|---|---|---|---|---|
| README must embed a current diagram showing the local proxy, how requests flow through it, and all nine providers including FreeAI; add its source and `.drawio.svg` export to Step 7 scope and diagram gate | Step 7 outcome/proofs and writable scope | None | Diagram gate for the README diagram source/export plus docs lint | Added documentation deliverable; no gate weakened |
| Record the user's explicit integration choice for Step 9: merge into main and push after the whole gate is green | Step 9 exact inputs | None | Step 9 commit, fast-forward merge and push proof | Earlier explicit user authorization, same integration path |

### Replanning rule

1. Continue Step 6 without change; Step 7 updates all documents, diagrams and generated models reference, creates/updates the README diagram, and runs its diagram gate.
2. Update README to nine providers, the FreeAI row in the Format × provider matrix, and embed the diagram at the top of the architecture explanation.
3. Rebind the plan digest and record the user's explicit approval in this session.
4. At Step 9 use the pre-authorized merge-to-main then push path; stop only if a gate is red or git rejects the merge/push.

### Digest proof

| Plan path | Digest command | Verification output | Approval source |
|---|---|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` | `shasum -a 256 /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md > /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md.sha256`, then `shasum -a 256 -c ...` | exit 0; `OK` (recorded in session record) | Explicit user instruction in session `ses_d9a4a978bffePcXS1fkzerdvlo`: "All the documents updated? All diagrams? The readme must include a diagran about the proxy, about how it works, and all the providers it integrates. Updated. And then please when everything is complete merge into main and push." |

Changed artifacts: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` and its `.sha256`; session record. Stale approval: prior digest `4288169b2ddebc7e5a7ae33fea4a5b377fa9493d71f836a41e6b4fdc22c4ad2d`. Dependent steps: Step 7 (expanded diagram/docs deliverable), Step 9 (integration path fixed to merge and push). Resumed step/progress: Step 6 in progress, progress 5/10.

## Amendment 04 — Whole-gate mutation scope includes every changed source file (2026-12-30)

### Change request

| Requested change | Affected requirement | Affected scenario | Affected gate | Classification |
|---|---|---|---|---|
| Extend Step 8's mutation `--files` list to include the three additional changed runtime source files discovered by `git status --porcelain`: `packages/core/src/domain/client-connection.ts`, `apps/proxy/src/adapters/inbound/cli/commands/login-command.ts`, `scripts/docs/models-reference.ts` | Step 8 whole-gate mutation scope | None | `bun scripts/gate/mutation.ts` covers every changed source file; score 100%, survived 0, no coverage 0 | Gate-scope correction following the plan's own instruction to record additional changed source files before the run |

### Replanning rule

1. Freeze the changed runtime source-file list before running the mutation gate: the three files named above plus the six already listed in Step 8.
2. Run the single mutation command over all nine files; record its count/killed/timeout/survived/no-coverage fields and any survivors.
3. Do not weaken coverage, mutation thresholds or tests; any survivor gets a killing test or an inline equivalence proof.
4. Rebind the plan digest and record the approval in this session before resuming Step 8.

### Digest proof

| Plan path | Digest command | Verification output | Approval source |
|---|---|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` | `shasum -a 256 /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md > /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md.sha256`, then `shasum -a 256 -c ...` | exit 0; `OK` (recorded in session record) | Plan Step 8 instruction "record any additional changed source file before run and amend plan if not listed" and the user's directive to execute the approved plan to completion |

Changed artifacts: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` and its `.sha256`; session record. Stale approval: prior digest `64969eb936b1d6ff70762580b0327fa3b2b464e03c5979a93d27e0e72ec56b90`. Dependent steps: Step 8 mutation command only. Resumed step/progress: Step 8, progress 7/10.

## Amendment 05 — Mutation gate scope follows the runner's workspace scope (2026-12-30)

### Change request

| Requested change | Affected requirement | Affected scenario | Affected gate | Classification |
|---|---|---|---|---|
| Remove `scripts/docs/models-reference.ts` from the Step 8 mutation `--files` list; run with `--tier unit --jobs 3` and scratch `--report`/`--cache` paths | Step 8 whole-gate mutation scope and evidence | None | `bun scripts/gate/mutation.ts` over every changed runtime source file in the architecture-assigned mutation workspaces (`packages/*`, `apps/*`); score 100%, survived 0, no-coverage 0 | Gate-scope correction after the first run measured 19 no-coverage mutants in `scripts/docs/models-reference.ts`: the runner resolves test directories only for `packages/*` and `apps/*` (`ownerWorkspace` in `scripts/gate/mutation.ts`), so a `scripts/` file has no killing test directory in the mutation tier and cannot be mutated without an out-of-scope test tier |

### Replanning rule

1. The mutation scope is the eight changed product source files under `packages/core`, `packages/provider-freeai` and `apps/proxy`; `scripts/docs/models-reference.ts` remains covered by the whole-gate e2e docs test (`apps/proxy/tests/e2e/docs.test.ts`) and is outside the mutation runner's workspace scope.
2. Remove the three redundant optional-property spreads in `packages/core/src/domain/model-details.ts` (the same fields are already spread from `out`); this eliminates three equivalent mutants without changing output.
3. The seven remaining survivors are killed with explicit unit tests in `packages/core/tests/unit/model-details.test.ts` and `apps/proxy/tests/unit/login-freeai.test.ts`; do not weaken tests, coverage or thresholds.
4. Rebind the plan digest and record the approval in this session before resuming Step 8.

### Digest proof

| Plan path | Digest command | Verification output | Approval source |
|---|---|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` | `shasum -a 256 /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md > /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md.sha256`, then `shasum -a 256 -c ...` | exit 0; `OK` (recorded in session record) | Plan-change control correction for a measured gate-scope defect; user's directive to execute the approved plan to completion and the prior approval of Amendment 04 |

Changed artifacts: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` and its `.sha256`; session record. Stale approval: prior digest `4709a7cd33f9043649928932c3cd8edf65575979ed9830014579b8740a56848e`. Dependent steps: Step 8 mutation command only. Resumed step/progress: Step 8, progress 7/10.

## Amendment 06 — Secret-scan oracle distinguishes the documented synthetic placeholder (2026-12-30)

### Change request

| Requested change | Affected requirement | Affected scenario | Affected gate | Classification |
|---|---|---|---|---|
| Replace the broad `freeai-test-key|api_key[:=]` scan with real-secret value patterns (`Bearer`/key-token shapes) plus a dedicated check that the synthetic placeholder never appears in committed captures under `docs/reference/2026-12-30-14-31-freeai-*` | Step 8 secret/personal-data scan row 17 | None | Whole-gate row 17 | Oracle correction: the prior command matched the documented synthetic placeholder in approved design prose and public upstream documentation examples (`api_key=os.environ[...]`); it did not match any real credential. The new command enforces the row's stated intent exactly: zero real key values, no synthetic key in captures, design/test prose allowed |

### Replanning rule

1. Run the corrected row 17 command in the main repository and record its exit 0 output.
2. No source, design, capture or test is changed by this amendment; only the plan's scan command and clarification are corrected.
3. Rebind the plan digest and record the approval before closing Step 8.

### Digest proof

| Plan path | Digest command | Verification output | Approval source |
|---|---|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` | `shasum -a 256 /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md > /Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md.sha256`, then `shasum -a 256 -c ...` | exit 0; `OK` (recorded in session record) | Plan-change control correction for a measured oracle defect in Step 8; user's directive to execute the approved plan to completion |

Changed artifacts: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` and its `.sha256`; session record. Stale approval: prior digest `ee52c4c5821c92094d7b163debcb200b46981ad1650914020a78b9eeb16c7bd2`. Dependent steps: Step 8 row 17 evidence only. Resumed step/progress: Step 8, progress 7/10.

## Retained table

| Path | Reason |
|---|---|
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-*.md` | Design and scenario deliverables |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-*.drawio` and `.drawio.svg` | Required diagram sources and exports |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-30-14-31-freeai-provider-api-openapi.yaml` | Provider API contract summary |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/2026-12-30-14-31-freeai-openapi.json` and `.sha256`, `...-freeai-llms-full.txt` and `.sha256`, `...-freeai-api.md` and `.sha256` | Reference captures and claim extract deliverables |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/plans/2026-12-30-14-31-freeai-provider-plan.md` and `.sha256` | Approved plan deliverable and bound digest sidecar |
| `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/sessions/ses_d9a4a978bffePcXS1fkzerdvlo.md` | Session record held/retained per session rule |

Residue: any temporary logs under `/private/var/folders/_m/jyv5nmsn4y305mjjcm_4fq240000gn/T/opencode/ses_d9a4a978bffePcXS1fkzerdvlo/2026-12-30-14-31-freeai-provider-plan` are not deliverables and are removed by absolute path with `test ! -e` proof at Step 10 (except any log explicitly listed in Retained above). No pre-existing files are deleted outside the session scratch exception and an approved draft plan under `~/.opencode/plan/` whose copy is approved.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `../design/2026-12-30-14-31-freeai-provider-plan.drawio` | plan | Plan: FreeAI provider delivery | none | top |
| `../architecture.drawio` | architecture | Architecture | none | host: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/architecture.drawio` (matrix updated at Step 7) |
