# Tier test cases — antigravity account roster

## Unit test cases

### Selection trigger and unit boundary

Source: `packages/core/src/domain/accounts.ts` (`accountOwner`, `activeAccount`) and
`packages/provider-antigravity/src/domain/constants.ts` (`MODEL_LIST_USER_AGENT`, `USER_AGENT`). Behavior:
provider-to-store ownership, explicit active-account selection and exact model-list/IDE User-Agent constants, pure
values with no I/O. Scenario tags use feature `account-roster`, use cases `uc-shared-account` and
`uc-roster-refresh`. Test files: `packages/core/tests/unit/account-roster.test.ts` and
`packages/provider-antigravity/tests/unit/client-profile.test.ts`.

### Branch ledger: shared account ownership

| Initial state | Event | Exact returned state | Mutation killed |
|---|---|---|---|
| provider `relay-agy` | `accountOwner` | `antigravity` | Removed alias / returned `relay-agy` |
| provider `opencode-go` | `accountOwner` | `opencode` | Removed existing alias / returned `opencode-go` |
| provider `antigravity` | `accountOwner` | `antigravity` | Changed fallback to a fixed provider |
| provider `claude` | `accountOwner` | `claude` | Changed identity fallback |
| pool `{accounts:[a,b], activeId:'b@x'}` | `activeAccount` | `b@x` | Ignored activeId / picked first account |
| pool `{accounts:[a,b], activeId:'gone@x'}` | `activeAccount` | `undefined` | Picked an inactive account |
| pool `{accounts:[]}` | `activeAccount` | `undefined` | Threw or fabricated account |
| `MODEL_LIST_USER_AGENT` | constant read | exact `antigravity/cli/1.6.3 (aidev_client; os_type=linux; arch=amd64; cl=1050865876; auth_method=consumer)` | Any character changed / old IDE string |
| `USER_AGENT` | constant read | unchanged `antigravity/ide/2.5.5 (aidev_client; os_type=linux; arch=amd64)` | CLI string leaked into global UA |

### State invariants across event sequences

Provider alias lookup is total over `ProviderId` and never returns an undefined owner. `activeAccount` returns only
the account whose id equals `activeId`; an unknown `activeId` or empty pool returns undefined. The model-list
constant is exactly the measured string and the global IDE constant is unchanged. Replaying the
lookup for every `PROVIDER_IDS` entry must preserve existing mappings and add only `relay-agy → antigravity`.

### Required data, fixtures and oracles

Immutable provider id literals and account pool literals; expected values are the table above. Assert both return
and unchanged inputs. No async operation exists in this unit, so timeout/cancellation are inapplicable.

### Isolation and cleanup

New values per test; no I/O, globals, or fake state. Reversed-order execution must produce identical results.

### Required diagrams

`none`: the stateless ownership/selection unit is described solely by the branch ledger; no state transition diagram adds information.

### Project-command bindings and binary gates

- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` or worktree: `bun test packages/core/tests/unit/account-roster.test.ts packages/provider-antigravity/tests/unit/client-profile.test.ts` → exit 0; ledger rows passed incl. both UA constants, failures 0.
- `bun run coverage` → exit 0; unit+component+arch coverage scope reports the new file branches covered; unit coverage reported, not gated.

## Component test cases

### Selection trigger and boundary

Feature `uc-shared-account` through `AccountAdminPort` / `AccountAdminService` plus the existing catalogs with
fakes at `CredentialStorePort`, `AntigravityApiPort`, `AntigravitySessionPort`, `KeyValueStorePort`; and the
`AntigravityApiClient` header law with a scripted transport. Test files:
`apps/proxy/tests/component/account-roster.test.ts` and `packages/provider-antigravity/tests/component/adapters.test.ts`.

### Port script and interaction ledger

| Case | Fake store/catalog response | Fake API/session behavior | Inbound result and interaction oracle |
|---|---|---|---|
| list `relay-agy` with active antigravity account | pool `{a,b, activeId:a}` | none | Same rows as list `antigravity`; no mutation of store |
| list `relay-agy` with empty antigravity store | empty pool | none | Empty account list; caller renders `no relay-agy accounts...` |
| use `relay-agy b` | pool `{a,b, activeId:a}` | none | `activeId` becomes `b`; account data unchanged; one update path |
| use `relay-agy missing` | pool `{a,b}` | none | UnknownAccountError naming relay-agy; `activeId` unchanged; no write |
| remove inactive `relay-agy b` | pool `{a,b, activeId:a}` | none | `b` removed; `a` still active |
| remove active `relay-agy a` | pool `{a,b, activeId:a}` | none | `a` removed; no active account auto-picked |
| catalog refresh after switch | kept list account `a`; store active `b` | `fetchAvailableModels` returns b roster | catalog fetches once for `b`; descriptors are b's; old descriptors absent |
| list with no active account | pool `{a}` no activeId | must not be called | ProviderAuthRequiredError naming `login antigravity`; zero fetch |
| malformed/empty list for new account | kept list account `a`; active `b` | API returns `{}` | descriptor set empty / defined unavailable behavior; no old roster leak |
| model-list header law | scripted transport | `fetchAvailableModels` call | request `user-agent` exact `MODEL_LIST_USER_AGENT`, body `{}`; all other calls exact `USER_AGENT` |
| model-list failure law | scripted transport 429/500 | `fetchAvailableModels` | 429 → quota with retry-after; other status → upstream error |

### Required data, fixtures and oracles

Fixed clock, memory credential/store fakes, synthetic account ids, separately authored descriptor lists for account
a and b. Expected rows and call counts come from the contract and fixture ids; assert active id, descriptor ids, fetch call
count, exact request headers and unchanged bodies/urls after each operation. Add a negative control fixture where the stale account list would fail the
oracle if returned.

### Isolation and cleanup

Fresh in-memory fakes per case; no real network, filesystem, or timers left. Assert zero pending tasks and no
unexpected fake calls; teardown runs after failed assertions.

### Required diagrams

**Architecture: account roster component boundary**

![2026-12-22-22-53-antigravity-account-roster-tier-tests](2026-12-22-22-53-antigravity-account-roster-tier-tests.drawio.svg)

**Sequence: shared account administration**

![2026-12-22-22-53-antigravity-account-roster-tier-tests-component-sequence.drawio](2026-12-22-22-53-antigravity-account-roster-tier-tests-component-sequence.drawio.svg)

### Project-command bindings and binary gates

- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` or worktree: `bun test apps/proxy/tests/component/account-roster.test.ts packages/provider-antigravity/tests/component/adapters.test.ts` → exit 0; cases passed, unexpected calls 0, live I/O 0, pending tasks 0.
- During final build `bun run coverage` and `bun run verify` → exit 0; component/unit mutation joins as killing suites.

## Live test cases

### Selection trigger and authorization

The model-list request header changes (User-Agent only); URL, body `{}`, credential, and endpoint stay the same.
Existing `AntigravityApiClient`, `RelayAgyUpstream`, OAuth and Cloud Code behavior is preserved otherwise. Real-account
roster and header proof is performed as the explicit Step 8 operator acceptance with the operator's own sign-in,
not as an automated live credential-bearing test. The
live dependency proof remains with the existing live suite rules; no new network test needs credentials in this
plan. This is recorded as not applicable for adapter round-trip cases because the adapter contract is unchanged;
the operator proof is a separate plan gate.

### Required data, fixtures and oracles

No fake live case; operator proof reads real `fetchAvailableModels` lists through the running proxy and compares
the measured model ids from the reference capture. If the operator declines a live sign-in, Step 8 is blocked and
reported, never replaced by a fake pass.

### Isolation and cleanup

Operator login writes only the proxy's accounts file; the previous account remains stored; no credential is printed
or copied. The plan records the active account id redacted and leaves the operator's external sign-in state intact.

### Required diagrams

`none`: the live adapter protocol is unchanged; the operator sequence is in the E2E diagram and Step 8 of the plan.

### Project-command bindings and binary gates

- `bun run proxy account list antigravity` and `bun run proxy models --refresh` in `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` → exit 0; output model count and ids compared with both measured captures; target `agy` ids missing 0; count may differ if upstream changes, in which case record the new measured list.

## E2E use case

### Selection trigger and journey boundary

Composition root: `apps/proxy/src/main/cli.ts` (real CLI/daemon and temp-home accounts file); replay upstreams from
`tests/support/e2e/upstreams.ts`; no port fakes in the tested path. The replay upstream observes the model-list
User-Agent and serves an expanded roster only for the exact CLI value. Test file:
`/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/tests/e2e/account-roster.test.ts`. Journey: manage
the shared account through `relay-agy`, switch active account, refresh both provider lists, and observe the new
account's roster. Negative companion covers unknown id, missing active account, failed fetch/kept-list fallback,
and malformed model-list response.

### Journey storyboard

| Checkpoint | User action or system observation | Independent success oracle |
|---|---|---|
| Start | Temp home has one antigravity account `a@example`, active | `account list antigravity` marks `a@example` |
| Shared list | Run `account list relay-agy` | Exact same account rows as antigravity; exit 0 |
| Switch | Add `b@example` in fixture/store and run `account use relay-agy b@example` | Exit 0, message names relay-agy/b; antigravity store activeId is `b@example` |
| Refresh | Run `models --refresh` / `POST /proxy/v1/models/refresh` | Both providers call upstream for b roster; returned model ids equal b fixture; replay sees `MODEL_LIST_USER_AGENT` on `fetchAvailableModels` |
| Header split | Run a generation request after refresh | Generation request still carries the IDE `USER_AGENT` |
| Remove | Run `account remove relay-agy b@example` | Exit 0, active cleared with documented message; no auto-pick |
| Negative | Unknown id and no active account | Exit !=0 / provider_auth_required; no inactive account selected |

### Negative companion

Run unknown account through `use`/`remove`, missing active account listing, upstream 500 on refresh (kept list
remains), malformed upstream body, a replay upstream that answers only the base roster when the exact CLI User-Agent
is absent (positive oracle fails on wrong header), and cancellation during refresh where the route supports it. Link the negative
cases in the same e2e suite with scenario tags `uc-shared-account` and `uc-roster-refresh`, both polarities.

### Required data, fixtures and oracles

Synthetic temp home and accounts fixture, replay model-list fixtures with distinct a/b rosters, deterministic
clock where needed, independent inspection of temp accounts file and response JSON. Capture sanitized stdout and
HTTP body; compare exact ids and active id, not only status.

### Isolation and cleanup

Run-owned temp home under `os.tmpdir()` through `tests/support/temporary.ts#removeTemporary`; no operator `.cache`
read/write, no secrets in reports. Teardown verifies temp home absent and no child daemon remains.

### Required diagrams

**Sequence: account alignment and model list proof**

![2026-12-22-22-53-antigravity-account-roster-tier-tests-e2e-sequence.drawio](2026-12-22-22-53-antigravity-account-roster-tier-tests-e2e-sequence.drawio.svg)

**Sequence: account alignment negative paths**

![2026-12-22-22-53-antigravity-account-roster-tier-tests-e2e-negative.drawio](2026-12-22-22-53-antigravity-account-roster-tier-tests-e2e-negative.drawio.svg)

### Project-command bindings and binary gates

- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy` or worktree: `bun test apps/proxy/tests/e2e/account-roster.test.ts` → exit 0; positive/negative checkpoints passed; replay header/roster observed; cleanup residue 0.
- `bun run test:e2e` and `bun run coverage:merged` → exit 0; E2E lines and branches exactly 100% over assigned scope incl. new files; no tier merging.
- E2E has no mutation gate; unit+component mutation score 100%.

## E2E negative cases

| Fault at boundary | Injection and evidence | User-visible oracle | State and recovery oracle |
|---|---|---|---|
| Invalid provider/id | `account use relay-agy missing@example` | exit 1 unknown_account | antigravity activeId unchanged; no write |
| Missing active account | fixture pool `{a}` no activeId | 401/provider_auth_required on model list | no inactive account selected; after `account use` recovers |
| Unknown provider | `account list not-a-provider` | usage exit 2 | store unchanged |
| Upstream error on refresh | replay server returns 500 | kept list remains with source note | stored copy intact; retry refresh succeeds |
| Malformed dependency response | replay returns non-object body | defined empty/unavailable behavior, no throw leak | old roster not leaked into new account; next valid response works |
| Removed active account | remove only active via relay-agy | documented no-active message; requests 401 | `account use` or login restores; other accounts preserved |
| Cancellation/cleanup | stop temp daemon during refresh | no residue daemon; temp home removed | cleanup command proves home absent |

## Project-command bindings and binary gates (negative)

`bun test apps/proxy/tests/e2e/account-roster.test.ts` → exit 0 with every row's case; `bun run test:e2e` → exit 0; teardown `test ! -e <temp-home>` → exit 0.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests.drawio` | architecture | Architecture: account roster component boundary | none | component test section |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests-component-sequence.drawio` | sequence | Sequence: shared account administration | component architecture | after component ledger |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests-e2e-sequence.drawio` | sequence | Sequence: account alignment and model list proof | none | E2E required diagrams |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-tier-tests-e2e-negative.drawio` | sequence | Sequence: account alignment negative paths | e2e sequence | E2E negative section |
