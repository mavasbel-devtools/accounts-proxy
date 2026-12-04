# opencode and opencode-go live cells blocked on account state

Date: 2026-12-04. Session: `ses_e1d2bb206ffeA1ncekZZy0G4WO`.
Plan: `docs/plans/2026-12-03-17-19-pi-live-providers-plan.md`, steps 1.2 and 2.1.
Status: **blocked**, user decisions 2026-12-03 (opencode-go) and 2026-12-04 (opencode). No code change in this repository can
clear these failures. Every status below is an upstream answer that the proxy forwards unchanged.

## Known

The pi live tier (`apps/pi-extension/tests/live`, run 2026-12-04 against a disposable daemon on `:4142`) passes for claude,
antigravity, openai, openrouter, cheaper-inference and the pi binary. The 12 failing cells are all opencode or opencode-go.
Evidence: the plan's `{S}/live.txt` (`25 pass / 13 fail`, the 13th being openai, which amendment 1 fixed) and the disposable
daemon's `proxy.log`, lines `opencode: … -> HTTP <status>` and `opencode-go: … -> HTTP <status>`.

### opencode-go (`apps/pi-extension/tests/live/pi-opencode-go.test.ts`, 6 cells)

| Cell model | Upstream status | Meaning |
|---|---|---|
| `claude-haiku-5-5` (anthropic-messages) | 403 | OpenCode Go subscription required |
| `gemini-4-argon` (google-generative-ai) | 403 | OpenCode Go subscription required |
| `crouton-alpha-free` (openai-responses, tool and thinking) | 410 | model deprecated upstream |
| `beam-free` (openai-completions, tool and thinking) | 410 | model deprecated upstream |

### opencode (`apps/pi-extension/tests/live/pi-opencode.test.ts`, 6 cells)

| Cell model | Upstream status | Meaning |
|---|---|---|
| `minimax-m2.1-free` (anthropic-messages, tool and thinking) | 400 | `Upstream request failed: Model is unavailable.` |
| `crouton-alpha-free` (openai-responses) | 410 | model deprecated upstream |
| `beam-free` (openai-completions) | 410 | model deprecated upstream (it answered 429 `FreeUsageLimitError` on 2026-12-03) |
| `gemini-3.5-flash-lite` (google-generative-ai, tool and thinking) | 402 | `This model is from OpenCode API, which is billed from your balance. Your balance is empty.` |

### Replacement probe (step 1.2): no opencode model works

15 plain turns (cap 32), free candidates first, all `toolCall: true` in the stored catalog:

| Status | Models |
|---|---|
| 400 `Model is unavailable` | minimax-m2.5-free, minimax-m3-free, qwen3.6-plus-free, qwen4-max-free, muse-spark-1.3-contributor-free, muse-spark-1.2-contributor-free, glm-5-free, kimi-k2.5-free, deepseek-v4-flash |
| 429 `FreeUsageLimitError` | big-pickle, deepseek-v4.1-flash-free |
| 402 balance empty | claude-haiku-5-5, gpt-5-nano, gemini-3.5-flash-lite |
| 410 `ModelDeprecated` | gemini-3-flash |

The stored catalog still lists every model in both tables, several of them marked `deprecated`. So the catalog cannot
choose a working replacement; only a probe can.

## Inferred

- opencode: every paid model returns 402 while the workspace balance is empty, and the free tier is either exhausted or
  withdrawn model by model. A working cell needs workspace credit, or a free-usage window that has reset.
  Inferred from the 402 body and the `FreeUsageLimitError` body.
- opencode-go: the 403 cells need an OpenCode Go subscription (memory #10066). The 410 cells need new free models picked
  by probe once a subscription exists.

## Not known

- When the opencode free-usage window resets. No `retry-after` header was observed.
- Whether the 400 `Model is unavailable` models are withdrawn for good or only for a while.

## What clears it

1. opencode: top up the workspace balance, or wait for the free reset. Then re-probe in the order of plan step 1.2, and edit
   `CELLS` / `THINKING_TURNS` in `pi-opencode.test.ts` to the first model that answers.
2. opencode-go: subscribe. Then re-probe its four apis the same way, and edit `pi-opencode-go.test.ts`.
