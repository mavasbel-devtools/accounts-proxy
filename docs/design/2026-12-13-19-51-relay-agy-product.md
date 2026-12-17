# Product capability tree — AP · relay-agy

![2026-12-13-19-51-relay-agy-product](2026-12-13-19-51-relay-agy-product.drawio.svg)

Defines what the proxy lets each actor accomplish with the new relay-agy provider before assigning modules.

## Selection and boundaries

- Request: user asked to plan the creation of `AP · relay-agy`, a provider built from the decompiled parts of the
  `agy` binary, beside the MITM-copy `AP · Antigravity` (session ses_d9a4a978bffePcXS1fkzerdvlo, 2026-12-14).
- Actors: a caller (opencode or pi through the proxy's dialects); the proxy operator (owns `proxy.yaml` and the
  Google account sign-in).
- Current behavior evidence: `AP · Antigravity` serves the Gemini format only
  (`packages/provider-antigravity/src/adapters/outbound/antigravity-provider.ts`, `formats=["gemini"]`); its
  request shape is reimplemented from MITM captures (`docs/reference/2026-10-13-02-52-live-validation-findings.md`).
  Activation of any subscription provider requires `enabled: true` plus `acknowledgeTermsRisk: true`
  (`packages/core/src/domain/config.ts`, `parseProxyConfig`).
- Intended outcome: a second provider id `relay-agy` (menu name `AP · relay-agy`) serving all four caller formats
  with translation at the relay seams, built from the measured control-point map
  (`docs/reference/2026-12-13-12-42-client-relay-control-points.md`, VALID shape
  `docs/reference/2026-12-13-12-42-client-relay-shapes/agy.json`). No `agy` binary runs at proxy runtime; the
  parts live in the proxy and use the operator's existing Google account. `AP · Antigravity` is preserved unchanged.
- Explicitly excluded: replacing or changing `AP · Antigravity` (evidence: side-by-side decision); running or
  driving a live `agy` process (evidence: user rejected the runtime dependency); new logins or credential stores
  (evidence: reuse of the existing antigravity account); account rotation (law: none, quota surfaced with
  retry-after); translating fields the target cannot carry (law: 400 `unsupported_feature`,
  `packages/core/src/domain/errors.ts`); new persistence (evidence: model-list cache base reused).

## Capability ownership

| Capability name | Parent capability | Actor and goal | Observable success | Failure and recovery | Scenario source |
|---|---|---|---|---|---|
| Chat over relay-agy in Gemini format | AP · relay-agy | Caller holds a Gemini turn and gets the model's answer | Exact answer bytes, streamed or whole, tool calls carried | Upstream 429 surfaced with retry-after; caller retries | `2026-12-13-19-51-relay-agy-feature.md`, Gemini acceptance |
| Chat over relay-agy in Messages format | AP · relay-agy | Caller holds an Anthropic Messages turn and gets the answer | Same answer content as the Gemini-native call for the same conversation | Untranslatable field ends the turn with 400 `unsupported_feature`; nothing is dropped silently | `2026-12-13-19-51-relay-agy-feature.md`, Messages acceptance |
| Chat over relay-agy in Chat Completions format | AP · relay-agy | Caller holds an OpenAI chat turn and gets the answer | Same answer content as the Gemini-native call | Same 400 rule as Messages | `2026-12-13-19-51-relay-agy-feature.md`, Chat acceptance |
| Chat over relay-agy in Responses format | AP · relay-agy | Caller holds an OpenAI Responses turn and gets the answer | Terminal response carries `response.output_item.done` items (rule I6) | Same 400 rule as Messages | `2026-12-13-19-51-relay-agy-feature.md`, Responses acceptance |
| List relay-agy models in opencode | AP · relay-agy | Caller picks `ap-relay-agy/<model>` from the menu | Menu shows `AP · relay-agy` with the ported catalog's models and limits | Unsigned account hides nothing but every turn answers 503 naming the fix | `2026-12-13-19-51-relay-agy-e2e.md`, picker journey |
| List relay-agy models in pi | AP · relay-agy | pi extension registers `ap-relay-agy` entries | `pi/models.json` carries one `ap-relay-agy` entry per model with its own api/baseUrl | Same 503 rule as opencode | `2026-12-13-19-51-relay-agy-e2e.md`, picker journey |
| Enable or disable relay-agy | Operate relay-agy | Operator flips one `proxy.yaml` key and reloads | Disabled provider answers 503 `ProviderDisabledError`; enabled answers turns | Invalid config is a startup error naming the key, never a silent default | `2026-12-13-19-51-relay-agy-negatives.md`, config campaign |

Authorization, cancellation, timeouts and dependency failures are owned once by the architecture tree's provider
node and referenced here, not repeated per leaf.

## Acceptance boundary

- Entry: a caller turn addressed to an `ap-relay-agy/*` model reaches the daemon with the proxy token; terminal:
  the complete answer (or the specified error) returns and the exchange is logged in the four-record audit.
- Changed behavior: none in any existing provider, route, config key, or document; the only additions are the
  `relay-agy` provider id, its config block, its menu entries, and its reference documentation. Preservation
  evidence: `bun run typecheck` exit 0 plus the arch/docs-in-step suites reporting zero new failures against the
  2026-12-14 baseline (2 pre-existing failures, recorded in the session record).

## Required diagrams

Product tree (root, capabilities, edges) plus one sequence per use case (chat turn; translated turn; picker;
enable/disable), all embedded below. Sources live beside this document per AGENTS.md 8.4.

![2026-12-13-19-51-relay-agy-product-sequence-chat](2026-12-13-19-51-relay-agy-product-sequence-chat.drawio.svg)

![2026-12-13-19-51-relay-agy-product-sequence-picker](2026-12-13-19-51-relay-agy-product-sequence-picker.drawio.svg)

Gates (2026-12-14): box-check `ok` on all three (5/5/4 boxes, one title cell each, product tree carries 3 zoom
links); freshness `test SVG -nt drawio` pass with content-count 1 on all three. Notation fallback recorded:
no C4 person/system stencil exists in the shape index, so all person/system/boundary boxes are plain labeled
rectangles — meaning preserved.

## Binary validation gates

Capability/scenario completeness binds to the repo's scenario-tag granularity generator under `scripts/gate/`
(exact path bound at plan step 1; blocks execution until bound and green): exit 0, every leaf above mapped,
zero orphan or missing negative scenarios. Diagram gates (`test {file}.drawio.svg -nt {file}.drawio`,
`grep -c '<svg[^>]*content='`, per-embed `test -e`, box check `ok`) run when the diagrams exist.

## Negative requirements

No existing capability is removed or altered by this addition. No turn is served to a caller without the proxy
token. No untranslatable field is dropped silently. No document here declares code complete; completion belongs to
the delivery plan's gates.

## Evidence and review

- Template source: `/Users/mavasbel/.config/opencode/templates/designs/documents/foundation/product-tree.md`;
  destination (this file):
  `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/design/2026-12-13-19-51-relay-agy-product.md`.
- Known facts: anatomy paths from the provider-wiring probe (registration `models.ts`, display names
  `client-connection.ts`, composition `container.ts:464-486`, routing `passthrough-service.ts`, error triple
  `errors.ts`); seam evidence (control-points record + VALID shape + `agy-turn.md` probes 1–8); intake answers
  (side-by-side, all four formats, no runtime agy, ported model fetch).
- Unresolved questions: none at product level; format-translation edge semantics belong to the interface contract
  (owner: planner, due before architecture approval).
- Review: Plannotator decision pending (round 1 opens after diagrams).

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `2026-12-13-19-51-relay-agy-product.drawio(.svg)` | product tree | Product: AP · relay-agy | none | top |
| `2026-12-13-19-51-relay-agy-product-sequence-chat.drawio(.svg)` | sequence | Sequence: relay-agy chat turn | product | diagrams section |
| `2026-12-13-19-51-relay-agy-product-sequence-picker.drawio(.svg)` | sequence | Sequence: relay-agy picker | product | diagrams section |
