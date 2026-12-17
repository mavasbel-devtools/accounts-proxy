// Unit tier: relay-envelope.ts — the ported outbound envelope and the catalog-exact thinking rule.
import { describe, expect, test } from "bun:test";
import { buildEnvelope, withThinkingBudget, type EnvelopeInput } from "@accounts-proxy/provider-relay-agy/domain/relay-envelope.ts";
import type { TrajectoryLabels } from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";

const labels: TrajectoryLabels = {
  last_step_index: "2",
  model_enum: "MODEL_PLACEHOLDER_M318",
  trajectory_id: "trajectory-uuid",
  used_claude: "false",
  used_claude_conservative: "false",
  used_non_gemini_model: "false",
};

const minimal: EnvelopeInput = { contents: [{ role: "user", parts: [{ text: "hello" }] }], generationConfig: {}, labels, sessionId: "42" };

describe("withThinkingBudget", () => {
  test("without a budget the caller's generation config passes through unchanged", () => {
    const base = { temperature: 0.5, thinkingConfig: { thinkingBudget: 1000 } };
    expect(withThinkingBudget(base, undefined)).toEqual(base);
  });

  test("the catalog's budget is written verbatim and includeThoughts defaults to true", () => {
    expect(withThinkingBudget({}, 4000)).toEqual({ thinkingConfig: { includeThoughts: true, thinkingBudget: 4000 } });
    expect(withThinkingBudget({ temperature: 0.5 }, -1)).toEqual({ temperature: 0.5, thinkingConfig: { includeThoughts: true, thinkingBudget: -1 } });
  });

  test("a zero budget is written (zero is a stated catalog value, not absence)", () => {
    expect(withThinkingBudget({}, 0)).toEqual({ thinkingConfig: { includeThoughts: true, thinkingBudget: 0 } });
  });

  test("the caller's explicit includeThoughts and other thinking keys are kept", () => {
    expect(withThinkingBudget({ thinkingConfig: { includeThoughts: false, extra: "kept", thinkingBudget: 1 } }, 4000)).toEqual({
      thinkingConfig: { includeThoughts: false, extra: "kept", thinkingBudget: 4000 },
    });
  });

  test("a non-object thinkingConfig is replaced [feature=relay-agy-chat-turn use-case=uc-gemini-turn tier=unit polarity=negative]", () => {
    expect(withThinkingBudget({ thinkingConfig: "bad" }, 7)).toEqual({ thinkingConfig: { includeThoughts: true, thinkingBudget: 7 } });
  });

  test("the caller's config object is never mutated", () => {
    const base = { thinkingConfig: { thinkingBudget: 1 } };
    withThinkingBudget(base, 2);
    expect(base).toEqual({ thinkingConfig: { thinkingBudget: 1 } });
  });
});

describe("buildEnvelope", () => {
  test("emits the captured key order with every optional field present [feature=relay-agy-chat-turn use-case=uc-gemini-turn tier=unit polarity=positive]", () => {
    const envelope = buildEnvelope({
      contents: [{ role: "model", parts: [{ text: "hi" }] }],
      systemInstruction: { role: "user", parts: [{ text: "rules" }] },
      tools: [{ functionDeclarations: [{ name: "run_command" }] }],
      toolConfig: { functionCallingConfig: { mode: "VALIDATED" } },
      generationConfig: { maxOutputTokens: 65536 },
      thinkingBudget: -1,
      labels,
      sessionId: "42",
    });
    expect(Object.keys(envelope)).toEqual(["contents", "systemInstruction", "tools", "toolConfig", "labels", "generationConfig", "sessionId"]);
    expect(envelope.generationConfig).toEqual({ maxOutputTokens: 65536, thinkingConfig: { includeThoughts: true, thinkingBudget: -1 } });
  });

  test("omits every absent optional field", () => {
    const envelope = buildEnvelope(minimal);
    expect(Object.keys(envelope)).toEqual(["contents", "labels", "generationConfig", "sessionId"]);
    expect(envelope.generationConfig).toEqual({});
    expect(envelope.sessionId).toBe("42");
  });

  test("a negative int64 session id is accepted as a decimal string end to end", () => {
    expect(buildEnvelope({ ...minimal, sessionId: "-9223372036854775808" }).sessionId).toBe("-9223372036854775808");
  });

});
