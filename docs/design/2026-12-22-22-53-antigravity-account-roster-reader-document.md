# Reader document — antigravity account roster

## Project README design

### README trigger and audience

Primary reader: an operator configuring `antigravity` and `relay-agy` who sees a model list smaller than the one
shown by `agy` or the Antigravity UI. Product purpose: one shared Google account powers both providers, and the model
list is the active account's upstream roster. Output destination: updates to
`/Users/mavasbel/Dev/repos/devtools/accounts-proxy/README.md` (Connect providers and a new account-roster note) and
the provider/API references. Exclusions: changing the client profile, automatic account rotation, credential import
from another tool, and reading credentials outside the proxy store.

### First successful result

Prerequisites: `bun` at the repository pin, the proxy built/available, the `antigravity` provider enabled with
`acknowledgeTermsRisk: true`, and the Google account that sees the expected roster. The clean path is:

1. `bun run proxy account list antigravity` — see accounts; `*` marks the active one.
2. If the desired account is absent, `bun run proxy login antigravity` in a browser signed in with that Google
   account; the fresh login becomes active. If it is already stored, `bun run proxy account use antigravity <id>`.
3. `bun run proxy account list relay-agy` — shows the same shared account (the alias added by this feature).
4. `bun run proxy models --refresh` — read both provider lists from the active account now.
5. Inspect `bun run proxy models antigravity` and `bun run proxy models relay-agy`; both list the account roster with
   the measured agy CLI model-list User-Agent (measured reference: 40 upstream ids, including all 23 `agy models`
   ids, in the 2026-12-23 capture). The proxy sends that User-Agent only on `fetchAvailableModels`; generation and
   other calls keep the IDE User-Agent. Credentials remain only in the proxy accounts file; never print tokens or
   full account identifiers in documentation.

### Reader navigation

README keeps the existing overview, configure and connect-provider tables; the `antigravity` and `relay-agy` rows
add the same-account and `account list/use/remove` guidance. The provider reference `antigravity`/`relay-agy` rows
state that both the active shared account and the measured agy CLI model-list User-Agent determine the roster, and
that `relay-agy` shares the account store; the API reference command
table states `account list/use/remove relay-agy` operate on the `antigravity` account. Detailed model-list
freshness rules remain in the existing model-catalog rules (M1–M6).

### Maintenance map

| Claim/command | Authoritative source | Validation environment | Owner | Review trigger |
|---|---|---|---|---|
| `account list relay-agy` shows the shared accounts | `packages/core/src/domain/accounts.ts` `accountOwner`; account command help | unit/component/e2e tests in the plan worktree | main | `accountOwner` or account-command change |
| Roster requires active account + exact CLI User-Agent on model list | root-cause analysis and both reference captures | measured 2026-12-22 and 2026-12-23; operator Step 8 | main | new model, tier or upstream header-gate observation |
| Refresh reads both provider lists now | `POST /proxy/v1/models/refresh` documented behavior | e2e account-roster test | main | model-list command change |
| Relay uses the shared account | `docs/reference/2026-10-17-19-26-providers.md` relay-agy row | container/relay-agy conformance tests | main | relay-agy provider change |

### Required diagrams

**Context: account roster setup**

![2026-12-22-22-53-antigravity-account-roster-reader-document](2026-12-22-22-53-antigravity-account-roster-reader-document.drawio.svg)

**Flowchart: account alignment recovery**

![2026-12-22-22-53-antigravity-account-roster-reader-document-flowchart-alignment](2026-12-22-22-53-antigravity-account-roster-reader-document-flowchart-alignment.drawio.svg)

### Fresh-reader gates

- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`: `bun run lint:docs` → exit 0, broken links 0, stale names 0.
- `bun test apps/proxy/tests/unit/docs-in-step.test.ts apps/proxy/tests/e2e/docs.test.ts` → exit 0; commands/references match code.
- The documented account commands run in the e2e account-roster test with a temp home → exit 0; no real browser opened.
- Operator live smoke (after sign-in) in Step 8: `bun run proxy models antigravity` and `bun run proxy models relay-agy` show the target account roster; count recorded in the plan evidence.

### Negative requirements

No guessed install command, real credential, unsupported platform promise, or copied stale procedure. Document
missing account, wrong account, missing roster (check active account and model-list User-Agent), unavailable
dependency, timeout, and failed refresh recovery. Retain smoke evidence,
unresolved H4 verifier, review verdict, and Diagrams table.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-reader-document.drawio` | context | Context: account roster setup | none | top |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-reader-document-flowchart-alignment.drawio` | flowchart | Flowchart: account alignment recovery | context | after first successful result |
