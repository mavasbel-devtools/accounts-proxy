# CLI contract: FreeAI key login

![2026-12-30-14-31-freeai-provider-cli-contract](2026-12-30-14-31-freeai-provider-cli-contract.drawio.svg)

## CLI change trigger

Executable: accounts-proxy CLI via `bun run proxy` in the repository and the packaged binary; current help source is the `CommandRoot` CLI tree under `apps/proxy/src/adapters/inbound/cli/` (inspect exact file paths during implementation and update this binding). Consumers: operator terminal, scripts calling help/version, existing gateway login tests. No new command grammar is invented: `login freeai` uses the existing gateway key-login path, with a hidden key prompt. Supported platform: repository's supported Bun/host; no shell-specific promise beyond existing CLI.

![2026-12-30-14-31-freeai-provider-cli-contract](2026-12-30-14-31-freeai-provider-cli-contract.drawio.svg)

## Invocation grammar

Lexical form: existing `login <provider>` command with provider `freeai`; key is entered only at the hidden prompt, never as a positional/flag value or environment variable. Precedence: explicit CLI command/help, then existing config/provider rules; no new env or fallback. Input encoding: terminal text; key is normalized by existing `normalizeApiKey` rules (trim/format rejection as implemented). Failures use existing exit codes: 0 success/help, 1 `error: <message>`, 2 usage error with usage text. Side effects: on success one `freeai` account is written through the existing locked account store; on refusal/failure the accounts file is byte-identical (except any existing lock metadata policy).

| Invocation/use case | Preconditions | stdout bytes/schema | stderr diagnostics | Exit code | Side effects |
|---|---|---|---|---|---|
| `login freeai` | tty interactive, valid key | success message from existing login service | none on success | 0 | one freeai account stored |
| `login freeai` | empty input or invalid/refused key | no success output | redacted error naming provider and reason | 1 | zero account changes |
| `login --help` or `help login` | none | existing help text includes login usage/options with provider list updated if needed | none | 0 | none |
| unknown command/flag | none | none | existing usage error naming command and usage | 2 | none |
| non-interactive invocation | stdin not a TTY or prompt unavailable | no prompt hang | existing CLI error explaining interactive requirement | 1 or existing documented code | none |

![2026-12-30-14-31-freeai-provider-cli-contract-sequence-login](2026-12-30-14-31-freeai-provider-cli-contract-sequence-login.drawio.svg)

## Terminal and automation policy

Hidden prompt: use existing hidden input mechanism; no echo; no key in argv, environment, logs, shell history; question text `FreeAI API key (freeai.com/settings/api): ` (exact wording bound in implementation tests). No new JSON mode or progress output. Signals/partial output follow existing CLI; interrupted login must not write a partial account (existing atomic writer). No compatibility/deprecation change to existing providers.

## Executable conformance gates

Unbound until implementation; bind exact CLI test paths from the inspected CLI tree (`apps/proxy/tests/...`, existing login tests) and expected outputs. Planned gates: help contains login provider list including FreeAI; positive key login via fake transport stores exactly one account and exits 0; missing/invalid/refused key exits 1 with redacted error and zero writes; unknown flag exits 2; pipe/non-TTY and interruption cases match existing CLI contract. Test runner exit 0 and zero fixture mismatch. Never print real key in test output.

## Negative requirements

Cover unknown flags, missing stdin, broken pipe, invalid encoding, timeout/cancellation, conflicting config, non-interactive mode, and ensure no secret appears in stdout/stderr or command arguments. No success message before durable store write.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-cli-contract.drawio | flowchart | Flowchart: FreeAI CLI contract | none | top |
| 2026-12-30-14-31-freeai-provider-cli-contract-sequence-login.drawio | sequence | Sequence: FreeAI CLI login | none | section |
