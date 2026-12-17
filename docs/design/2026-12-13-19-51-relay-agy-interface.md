# Internal port contract — relay-agy seams

![2026-12-13-19-51-relay-agy-interface-sequence-envelope](2026-12-13-19-51-relay-agy-interface-sequence-envelope.drawio.svg)

The boundary where the ported agy parts meet the proxy's dialects: one envelope builder, one answer reader, one
steering lookup, one model fetch. Parties: caller side = the four dialect codecs (producer of turns, consumer of
answers); provider side = `RelayAgyProvider` + ported domain (consumer of turns, producer of upstream bytes).
Owner: proxy. Architecture port: the provider-internal outbound ports of `packages/provider-relay-agy`
(declared in the architecture record). Excluded transports: none beyond the existing upstream HTTPS and loopback
HTTP; no new transport is added.

## Contract selection and parties

Producer/consumer per operation is listed below; the answer path reverses the roles. Input, output and error
schemas bind to the port declarations (absolute paths in the architecture record) and to the measured fixtures
(control-points record, probes 1–8) at the same ported-parts revision. Units: tokens are integers, budgets are
integers verbatim from the catalog, text is UTF-8, ids are decimal strings where the wire demands it (int64
`sessionId` stays a string end to end). Unknown-field policy: strict — unknown or untranslatable fields refuse
with 400 before any side effect. Schema evolution: a new agy binary revision re-pins the control-point map and
re-runs the contracts record; mixed revisions never run.

## Signatures and meaning

| Operation | Input abstraction and constraints | Return abstraction | Preconditions | Postconditions |
|---|---|---|---|---|
| `buildEnvelope` (O) | Caller turn in one of four formats + resolved model + usable session; effort optional | Upstream `GenerateContent` request bytes per the ported builder | Signed-in account; model in the ported catalog; no untranslatable field unless lossy allowed | Request bytes diff-empty against the measured fixture for the parity conversation |
| `readAnswer` (I) | Upstream response bytes for an envelope built by `buildEnvelope` | Caller-format answer (text, tool calls, media notes, usage) | Envelope built by this provider; stream chunks in order | Content parity across formats; terminal Responses item carries `output_item.done` |
| `steerModel` (S) | Model id + optional effort (`low`/absent) | Model label + catalog-exact `thinkingBudget` | Model in the ported catalog | Absent effort yields the client default (measured: High, probe 2); budget verbatim, never derived |
| `fetchModels` | Usable session | Descriptor list with limits and family flags | Usable session | 18-model parity with the measured list; tab/image families keep their flags |

Absent effort means client default; empty text means empty text (never dropped); zero budget means zero only if
the catalog states zero; unknown model means refusal, never guessing. Mutable data is owned by the builder until
return; calls are synchronous in-process with the daemon's existing timeout budget; cancellation propagates and
leaves no staged turn (the provider stages nothing durable); idempotency key is the turn itself — retries build
an identical envelope.

## Error algebra

| Error | Observable cause | Retry | Remaining side effects | Caller recovery |
|---|---|---|---|---|
| `UnsupportedFeatureError` (400) | Untranslatable field without lossy | Never (same bytes fail identically) | Zero upstream calls | Resend without the field, or resend lossy |
| `InvalidRequestError` (400) | Malformed turn for the declared format | After fixing the bytes | Zero upstream calls | Fix and resend |
| `ProviderDisabledError` (503) | Disabled provider or unsigned account | After enabling / signing in | Zero upstream calls | Flip config / run login |
| Upstream 429 with retry-after | Quota exhausted | After the window, same bytes | One counted attempt | Wait and retry; no rotation |
| Upstream 5xx / timeout | Vendor failure | Bounded, same envelope | At most one counted attempt per try | Retry within budget |
| Unknown error | Anything unlisted | Never automatically | Nothing staged; turn ends | Report with the exchange log slice |

Adding operations, fields, or errors requires a contracts-record row and a re-pin; rollout order: builder first,
fixtures second, codecs last; mixed revisions are refused by the digest check.

## Required diagrams

Main: `Sequence: ported envelope delivery` (caller, dialect codec, provider port, ported builder, upstream;
success, 400/503 refusal, all with checks-before-effects), embedded top. Context: none (boundary stays inside
the existing trust domains — see architecture context).

![2026-12-13-19-51-relay-agy-interface-sequence-envelope](2026-12-13-19-51-relay-agy-interface-sequence-envelope.drawio.svg)

Gates (2026-12-14): box-check `ok` (4 lifelines + `alt` frame, 10 labeled edges); freshness content-count 1;
main-session PNG inspection confirmed ordered rows and zero box crossings. Cancellation/timeout paths are owned
by the resilience record (hosted state + 429 sequences).

## Conformance gates

Bind at plan step 1: builder-side fixture replay (exact command then) and consumer-side codec acceptance (exact
command then), both exit 0, every operation and error above exercised on both sides, zero incompatible changes
against the pinned control-points digest. Missing checks block execution. Diagram gates per 8.4 with the drawings.

## Negative requirements

Malformed values refuse before side effects; no adapter-specific type crosses the port; no retry of a refused
envelope without a changed key. Denial, unknown error, expired deadline, cancellation race, duplicate turn, and
unsupported binary revision are all covered above.

## Evidence and review

Sources: control-points record, VALID shape, `agy-turn.md` probes, anatomy paths. Open questions: none (remaining
verifiers named in the architecture record). Template source:
`/Users/mavasbel/.config/opencode/templates/designs/documents/foundation/interface-contract.md`; this destination:
`/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-13-19-51-relay-agy-interface.md`.
Review: Plannotator decision pending.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `2026-12-13-19-51-relay-agy-interface-sequence-envelope.drawio(.svg)` | sequence | Sequence: ported envelope delivery | none (main) | top |
