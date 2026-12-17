# Feature: relay-agy chat turn

One user capability as observable business rules, independent of implementation: a caller holding a turn in any
of the four formats gets the model's answer through `relay-agy`, or a specified refusal.

## Selection trigger

New capability needs acceptance examples (product tree `2026-12-13-19-51-relay-agy-product.md`).

## Granularity structure

The scenario-granularity gate (`scripts/gate/granularity-report.ts`) reads one `### Feature` heading followed by
one `#### uc-` heading per use case, and one dependencies paragraph. Every use case expects a positive and a
negative scenario in the unit, component and e2e tiers, tagged
`[feature=<id> use-case=<uc> tier=<tier> polarity=<positive|negative>]` in the test file that carries the case.

### Feature `relay-agy-chat-turn`

#### uc-gemini-turn

A caller sends one turn in Gemini format; the answer carries the model's exact content in Gemini format and the
exchange log holds all four records.

#### uc-format-parity

The same conversation sent as Messages, Chat, Responses and Gemini yields the same text and tool calls.

#### uc-untranslatable-refusal

A caller's field the Gemini cell cannot carry ends the turn with 400 `unsupported_feature` (or `invalid_request`
for a malformed value), no partial answer, zero upstream calls.

#### uc-no-account

With no usable Google account the turn answers 503 `provider_disabled` naming the sign-in fix, zero upstream
calls.

Dependencies per use case: uc-gemini-turn → none; uc-format-parity → none; uc-untranslatable-refusal → none; uc-no-account → none.

## Feature narrative and rules

As an opencode caller, I send a turn to `ap-relay-agy/<model>` so the client's own parts answer it.

| Rule | Observable promise | Source to bind |
|---|---|---|
| Answer in the caller's format | The answer parses as the requested format and carries the model's exact content | Relay law, AGENTS.md section 1 |
| Content parity across formats | The same conversation answered over Gemini and over Messages carries the same text and tool calls | Control-points record, `docs/reference/2026-12-13-12-42-client-relay-control-points.md` |
| Refuse the untranslatable | A field the Gemini cell cannot carry ends the turn with 400 `unsupported_feature` | `packages/core/src/domain/errors.ts`, `UnsupportedFeatureError` |
| Never drop silently | Without `x-proxy-lossy: 1` nothing is dropped; with it the response reports `x-proxy-dropped` | Behavior law, AGENTS.md section 4 |
| Refuse without sign-in | With no usable Google account the turn answers 503 naming the fix | `ProviderDisabledError`, `packages/core/src/domain/errors.ts` |

The capability's outcome is a complete answer in the caller's format whose content equals the Gemini-native answer
for the same conversation. Its invariant is conservation of meaning: the translated answer plus the refusal set
exactly covers the caller's request — no field is answered and dropped at once. Add a competing-format example for
the same conversation: the Gemini call and the Messages call both succeed, carry the same text, and the exchange
log holds all four records for each.

## Acceptance examples

```gherkin
Feature: relay-agy chat turn
  Scenario: Gemini turn answered
    Given model ap-relay-agy/gemini-4-hydrogen and prompt "Say hello"
    When the caller sends one Gemini turn
    Then the answer is "Hello!" (or the model's exact greeting) with exit parity to the native call
    And the exchange log holds client-request, upstream-request, upstream-response, client-response

  Scenario: Same conversation over Messages
    Given the same conversation as the Gemini scenario
    When the caller sends it in Messages format
    Then the text equals the Gemini answer's text and tool calls match one for one

  Scenario: Untranslatable field refused
    Given a Messages turn carrying a field the Gemini cell cannot carry
    When the caller sends it without x-proxy-lossy
    Then the turn ends with 400 unsupported_feature
    And no partial answer is delivered

  Scenario: No signed-in account
    Given relay-agy enabled with no usable Google account
    When the caller sends any turn
    Then the turn answers 503 naming the sign-in fix
    And no upstream call is attempted
```

## Required data, fixtures and oracles

Use synthetic prompt "Say hello", the measured Hydrogen model, a fixed minimal conversation for the parity pair,
one known-untranslatable field, and an unsigned-account fixture. Assert answer text equality across formats,
status codes, and four-record log presence from independent reads, not merely the success message. Add tool-call,
streaming-chunk, timeout and cancellation examples where the interface contract exposes them; record a reason for
each inapplicable path in the e2e record.

## Isolation and cleanup

Give each example its own model/prompt namespace and reset the exchange log cursor between examples. Remove only
run-owned log slices and fixtures. The cleanup binding must query that namespace and return zero remaining owned
records, including after a failed assertion.

## Required diagrams

Covered by the product tree's `Sequence: relay-agy chat turn` (embedded there, not duplicated here).

## Project-command bindings and binary gates

Bound at plan step 1 (all run from `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`):

- Daemon launch: `bun scripts/gate/run-tests.ts e2e` (harness `tests/support/e2e/proxy-process.ts:165`
  spawns `bun --preload scripts/gate/e2e-coverage-preload.ts apps/proxy/src/main/cli.ts serve` with
  `ACCOUNTS_PROXY_HOME` pointed at a per-test hermetic home; manual equivalent exports
  `ACCOUNTS_PROXY_HOME` the same way and runs the same entry).
- Turn-send: the tier selectors `bun scripts/gate/run-tests.ts unit`, `... coverage`, `... e2e`, plus
  `bun scripts/gate/merge-coverage.ts` for the merged tier; hermetic upstreams answer from committed captures.
- Log inventory: exchange JSONL under the hermetic home's `logs/`; console stays clean per AGENTS.md §4.
- Cleanup: hermetic homes are created under `os.tmpdir()` and removed only via
  `tests/support/temporary.ts#removeTemporary`; `ACCOUNTS_PROXY_HOME` is process-scoped, operator config untouched.
- Acceptance execution: the feature's scenario rows map to test files carrying its scenario tags; the
  granularity gate below is the binding proof.
- Scenario granularity: `bun scripts/gate/granularity-report.ts` → exit 0 with zero problems. The generator
  reads `GRANULARITY_DESIGNS` (currently the pi-compatibility record) and `### Feature` / `#### uc-` headings;
  plan step 9 extends the design list and heading convention to these relay-agy records before the gate binds.
- Cleanup verification: each e2e test's hermetic home is removed at teardown; `test ! -e <home>` → `0`.
  A missing binding blocks completion.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| host: `2026-12-13-19-51-relay-agy-product.md` | sequence | Sequence: relay-agy chat turn | product | product §Required diagrams |
