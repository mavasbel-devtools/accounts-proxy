# Mutation-killing cases: FreeAI provider

![2026-12-30-14-31-freeai-provider-mutation-cases](2026-12-30-14-31-freeai-provider-mutation-cases.drawio.svg)

## Selection trigger and scope

Scope planned until the mutation runner produces a measured report: new FreeAI source files, changed core provider identity/reference map, and changed composition wiring. Killing suites: unit and component tests together. E2E has no mutation gate. Baseline must be green before mutation; every survivor needs a killing test or inline `# pragma: no mutate` marker with an operator name and equivalence proof. No measured report exists yet; this document lists the required discrimination cases before implementation.

## Mutation investigation ledger

| Original behavior | Mutated behavior | Minimal discriminating input | Required oracle | Classification |
|---|---|---|---|---|
| Root must be object with array data | Accept any object or skip root validation | null, array, object with data string | controlled error and no models | Planned unit kill |
| Only free true rows included | Include free false row | two rows one free false | only free true id returned | Planned unit kill |
| Id must be nonempty string | Accept empty/non-string id | empty string and numeric id | row skipped, no invalid id | Planned unit kill |
| Capability true/false/absent handled | Default absent to false or true | capability `vision` absent and true in separate rows | absent detail omitted, true detail set | Planned unit kill |
| Formats only `openai-chat` | Add/omit format | parsed model | exact `["openai-chat"]` | Planned unit kill |
| Header is Bearer key | Omit/alter Authorization | catalog fetch | exact header in fake transport call | Planned component kill |
| Request id header is `x-request-id` | Change header name | upstream answer with x-request-id | client receives exact header | Planned component/E2E kill |
| Non-200 model list throws | Parse error body | 401/500 response | fallback used and refresh failure logged | Planned component kill |
| Key check 200 only | Accept 401/403 | key check statuses | refused status throws auth error, no account write | Planned component/CLI kill |
| Unsupported format refused | Forward endpoint | Messages/Responses/Gemini request | 400 unsupported_feature, transport calls zero | Planned component/E2E kill |
| No auto rotation | Retry/rotate on 429/401 | single FreeAI account, upstream 429/401 | exact one upstream call per request, client receives status/retry-after | Planned component/E2E kill |
| Secret not echoed | Include key in error/log | refused key body | error/log contains no key bytes | Planned security/abuse kill |

![2026-12-30-14-31-freeai-provider-mutation-cases](2026-12-30-14-31-freeai-provider-mutation-cases.drawio.svg)

## Required data, fixtures and oracles

Synthetic key, literal model JSON, fixed expected outputs and previous-valid/builtin list states. Run original tests before each mutant: killing test must pass on original and fail on intended mutant; unrelated failure is not evidence. Timeouts recorded separately with calibrated budget from existing mutation runner. No equivalence claim is made yet.

## Isolation and cleanup

Mutation runs in the repository runner's isolated workdirs; never leave mutated source in worktree; compare source digest before/after; remove owned mutation workdirs explicitly and assert no pending workers. Final report and command paths are bound by the plan.

## Project-command bindings and binary gates

Unbound until implementation. Planned commands from worktree: baseline `bun run coverage`; changed-file mutation `bun scripts/gate/mutation.ts --files <comma-separated changed source files> --report <scratch report>`; verify report with `bun scripts/gate/mutation.ts --check-report <report>`. Expected exit 0, score 100%, survived 0, no coverage 0. The plan must replace this paragraph with literal paths and exact expected output at execution.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-mutation-cases.drawio | flowchart | Flowchart: FreeAI mutation case ledger | none | top |
