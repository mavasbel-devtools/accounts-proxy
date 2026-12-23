# CLI or file contract — antigravity account roster

## Command-line interface contract

### CLI change trigger

Executable: `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/apps/proxy/src/main/cli.ts` through
`bun run proxy`. Verified help source: `apps/proxy/src/adapters/inbound/cli/commands/account-command.ts` and
`proxy-commands.ts`. Supported host: macOS/Linux shell as the repository's CLI tests; consumers: operators and
scripts using `account list`, `account use`, `account remove`. Changed boundary: provider argument `relay-agy` on
those three account commands now resolves to the `antigravity` account store. Excluded: `login relay-agy` (still
503 `provider_disabled`), account storage format, and non-account commands.

### Invocation grammar

`account list <provider>`, `account use <provider> <account-id>`, `account remove <provider> <account-id>` keep the
existing grammar; `<provider>` accepts `relay-agy` and resolves through `accountOwner` to `antigravity`. No new flag,
default, stdin, config precedence, or working-directory rule is added. Output uses existing literal lines; no
interactive prompt exists for these commands.

| Invocation/use case | Preconditions | stdout bytes/schema | stderr diagnostics | Exit code | Side effects |
|---|---|---|---|---|---|
| `bun run proxy account list relay-agy` | accounts file readable; antigravity pool may be empty or populated | One line per antigravity account: `* <id>` when active, `  <id>` otherwise, optional `  (<label>)` when label differs, optional `  [needs login: <reason>]`; or `no relay-agy accounts; run: bun run proxy login relay-agy\n` | none on success; store error on stderr with exit 1 | 0 success, 1 store failure, 2 usage error | none |
| `bun run proxy account use relay-agy <id>` | `<id>` exists in the antigravity pool | `active relay-agy account: <id>\n` | `error: no relay-agy account "<id>"\n` (measured; `unknown_account`) on stderr; exit 1 | 0 success, 1 unknown/store failure, 2 usage error | locked write of antigravity `activeId` only; all account data keys preserved |
| `bun run proxy account remove relay-agy <id>` | `<id>` exists in the antigravity pool | `removed relay-agy account: <id>\n` plus, when the active one is removed, `no active relay-agy account; run: bun run proxy account use relay-agy <account-id>\n` or, when empty, `no relay-agy accounts left; run: bun run proxy login relay-agy\n` | `error: no relay-agy account "<id>"\n` (measured; `unknown_account`) or store error on stderr; exit 1 | 0 success, 1 unknown/store failure, 2 usage error | locked update of antigravity pool; token payload removed only for the named id; never selects another active account |
| `bun run proxy login relay-agy` | provider enabled | none | `error: relay-agy is disabled; enable it with acknowledgeTermsRisk: true in proxy.yaml\n` (measured; error code `provider_disabled`) | 1 (existing error path) | none; no account write |

### Terminal and automation policy

Commands are noninteractive; no prompt, color, progress, paging, or secret argument exists. Stdout stays the exact
single-purpose lines above; diagnostics go to stderr and never into stdout. Exit code 2 is reserved for malformed
argument counts (existing usage tests). Compatibility: existing `antigravity` invocations are unchanged; `relay-agy`
was previously a non-existent account store, so existing scripts had nothing to migrate. Old-script fixtures in
`apps/proxy/tests/e2e/cli-errors.test.ts` and `cli-commands.test.ts` stay valid.

### Required diagrams

**Flowchart: shared account command precedence**

![2026-12-22-22-53-antigravity-account-roster-cli-contract](2026-12-22-22-53-antigravity-account-roster-cli-contract.drawio.svg)

**Sequence: shared account command**

![2026-12-22-22-53-antigravity-account-roster-cli-contract-sequence-shared-account](2026-12-22-22-53-antigravity-account-roster-cli-contract-sequence-shared-account.drawio.svg)

### Executable conformance gates

- In `/Users/mavasbel/Dev/repos/devtools/accounts-proxy`: `bun test apps/proxy/tests/unit/cli-commands.test.ts apps/proxy/tests/e2e/cli-errors.test.ts apps/proxy/tests/e2e/account-roster.test.ts` → exit 0; positive/malformed/denied/non-TTY cases match exact streams; fixture mismatches 0.
- `bun run proxy help account list` / `account use` / `account remove` → exit 0; help text unchanged except documented provider example where the plan edits docs.
- Diagram gate: fresh SVG embed and `box_check.py` → `ok`.

### Negative requirements

Never prompt in a noninteractive mode, mix diagnostics into stdout, print a secret argument, or report success after
a failed store effect. Cover unknown provider, unknown id, missing argument, store read failure, malformed store,
and removal of the only active account. Retain version/help evidence, review verdict, unresolved verifiers, and
Diagrams table.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| `docs/design/2026-12-22-22-53-antigravity-account-roster-cli-contract.drawio` | flowchart | Flowchart: shared account command precedence | none | top |
| `docs/design/2026-12-22-22-53-antigravity-account-roster-cli-contract-sequence-shared-account.drawio` | sequence | Sequence: shared account command | flowchart | after invocation grammar |
