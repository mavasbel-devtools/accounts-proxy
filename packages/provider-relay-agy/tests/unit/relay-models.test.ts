// Unit tier: relay-models.ts — the ported `fetchAvailableModels` answer, catalog-exact budgets and family flags.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  descriptorDetails,
  descriptorLimits,
  excludedModelIds,
  toModelInfo,
  toRelayDescriptors,
  type RelayModelDescriptor,
} from "@accounts-proxy/provider-relay-agy/domain/relay-models.ts";

const fixture = (name: string): unknown => JSON.parse(readFileSync(join(import.meta.dir, "..", "fixtures", name), "utf8"));

const descriptor = (overrides: Partial<RelayModelDescriptor> = {}): RelayModelDescriptor => ({
  wireId: "model-x",
  displayName: "Model X",
  maxTokens: 1_048_576,
  maxOutputTokens: 65_536,
  supportsImages: false,
  supportsThinking: false,
  supportsVideo: false,
  recommended: false,
  enumPlaceholder: "MODEL_X",
  ...overrides,
});

describe("excludedModelIds", () => {
  test("tab ids and deprecated ids with and without a replacement", () => {
    expect(
      excludedModelIds({ tabModelIds: ["tab_a", 7], deprecatedModelIds: { old: { newModelId: "new" }, gone: "text" } }),
    ).toEqual([
      { wireId: "tab_a", reason: "tab-completion" },
      { wireId: "old", reason: "deprecated", replacement: "new" },
      { wireId: "gone", reason: "deprecated" },
    ]);
  });

  test("absent or non-array exclusions state none", () => {
    expect(excludedModelIds({})).toEqual([]);
    expect(excludedModelIds({ tabModelIds: "tab_a", deprecatedModelIds: [] })).toEqual([]);
    expect(excludedModelIds({ deprecatedModelIds: null })).toEqual([]);
  });
});

describe("toRelayDescriptors", () => {
  test("the measured plugin sample maps every kept entry with catalog-exact values", () => {
    expect(toRelayDescriptors(fixture("fetch-available-models.sample.json") as Record<string, unknown>)).toEqual([
      {
        wireId: "gemini-2.5-flash-thinking",
        displayName: "Gemini 3.1 Flash Lite",
        maxTokens: 1_048_576,
        maxOutputTokens: 65_535,
        supportsImages: false,
        supportsThinking: false,
        supportsVideo: false,
        recommended: false,
        enumPlaceholder: "MODEL_GOOGLE_GEMINI_2_5_FLASH_THINKING",
        quota: { remainingFraction: 0.9878784, resetTime: "2026-08-26T01:23:54Z" },
      },
      {
        wireId: "gemini-3.6-flash-low",
        displayName: "Gemini 3.6 Flash (Low)",
        maxTokens: 1_048_576,
        maxOutputTokens: 65_536,
        supportsImages: true,
        supportsThinking: true,
        supportsVideo: true,
        thinkingBudget: 1000,
        minThinkingBudget: 32,
        recommended: true,
        tagTitle: "Fast",
        enumPlaceholder: "MODEL_PLACEHOLDER_M73",
        quota: { remainingFraction: 0.9878784, resetTime: "2026-08-26T01:23:54Z" },
      },
      {
        wireId: "gemini-3.7-flash-tiered",
        displayName: "Gemini 3.7 Flash (Tiered)",
        maxTokens: 1_048_576,
        maxOutputTokens: 65_536,
        supportsImages: true,
        supportsThinking: true,
        supportsVideo: false,
        thinkingBudget: -1,
        minThinkingBudget: 32,
        recommended: false,
        enumPlaceholder: "MODEL_PLACEHOLDER_M74",
        quota: { remainingFraction: 0.5, resetTime: "2026-08-26T01:23:54Z" },
      },
      {
        wireId: "chat_20706",
        displayName: "Chat (no output limit)",
        maxTokens: 1_048_576,
        maxOutputTokens: 0,
        supportsImages: false,
        supportsThinking: false,
        supportsVideo: false,
        recommended: false,
        enumPlaceholder: "MODEL_PLACEHOLDER_CHAT",
      },
    ]);
  });

  test("the measured 18-model list round-trips diff-empty", () => {
    const mapped = toRelayDescriptors(fixture("fetch-available-models.measured-18.json") as Record<string, unknown>);
    expect(mapped).toEqual(fixture("measured-18.descriptors.json") as RelayModelDescriptor[]);
    expect(mapped).toHaveLength(18);
  });

  test("the thinking budget is the list's number verbatim, never conditioned on supportsThinking", () => {
    const [d] = toRelayDescriptors({ models: { m: { thinkingBudget: 0, minThinkingBudget: -2 } } });
    expect(d?.thinkingBudget).toBe(0);
    expect(d?.minThinkingBudget).toBe(-2);
    expect(d?.supportsThinking).toBe(false);
  });

  test("a display name two entries share gains the wire id; a unique name stays as stated", () => {
    const mapped = toRelayDescriptors({
      models: { a: { displayName: "Same" }, b: { displayName: "Same" }, c: { displayName: "Other" }, d: {} },
    });
    expect(mapped.map((m) => m.displayName)).toEqual(["Same (a)", "Same (b)", "Other", "d"]);
  });

  test("a non-record model entry and a missing models record state nothing", () => {
    expect(toRelayDescriptors({ models: { a: 1, b: null, c: ["x"] } })).toEqual([]);
    expect(toRelayDescriptors({})).toEqual([]);
    expect(toRelayDescriptors({ models: [] })).toEqual([]);
  });

  test("non-numeric, non-finite and non-string fields take their absent form", () => {
    const [d] = toRelayDescriptors({
      models: { m: { maxTokens: "big", maxOutputTokens: Number.NaN, thinkingBudget: Number.POSITIVE_INFINITY, tagTitle: 7, model: 9 } },
    });
    expect(d).toMatchObject({ maxTokens: 0, maxOutputTokens: 0, enumPlaceholder: "" });
    expect(d?.thinkingBudget).toBeUndefined();
    expect(d?.tagTitle).toBeUndefined();
  });

  test("flags are true only for the literal true", () => {
    const [d] = toRelayDescriptors({
      models: { m: { supportsImages: "true", supportsThinking: 1, supportsVideo: false, recommended: "yes" } },
    });
    expect(d).toMatchObject({ supportsImages: false, supportsThinking: false, supportsVideo: false, recommended: false });
  });

  test("a quota is kept only when both fields are stated", () => {
    const [full, partial, other] = toRelayDescriptors({
      models: {
        a: { quotaInfo: { remainingFraction: 0.25, resetTime: "t" } },
        b: { quotaInfo: { remainingFraction: 0.25 } },
        c: { quotaInfo: { resetTime: "t" } },
      },
    });
    expect(full?.quota).toEqual({ remainingFraction: 0.25, resetTime: "t" });
    expect(partial?.quota).toBeUndefined();
    expect(other?.quota).toBeUndefined();
    expect(toRelayDescriptors({ models: { d: { quotaInfo: "x" } } })[0]?.quota).toBeUndefined();
  });

  test("mime types keep only the types the list marks true", () => {
    const [none, allFalse, mixed] = toRelayDescriptors({
      models: {
        a: { supportedMimeTypes: {} },
        b: { supportedMimeTypes: { "image/png": false } },
        c: { supportedMimeTypes: { "image/png": true, "text/csv": "yes", "application/pdf": true } },
      },
    });
    expect(none?.mimeTypes).toBeUndefined();
    expect(allFalse?.mimeTypes).toBeUndefined();
    expect(mixed?.mimeTypes).toEqual(["image/png", "application/pdf"]);
    expect(toRelayDescriptors({ models: { d: { supportedMimeTypes: [] } } })[0]?.mimeTypes).toBeUndefined();
  });
});

describe("descriptorLimits", () => {
  test("each window is stated independently and verbatim, never clamped", () => {
    expect(descriptorLimits(descriptor())).toEqual({ contextWindow: 1_048_576, maxOutputTokens: 65_536 });
    expect(descriptorLimits(descriptor({ maxOutputTokens: 0 }))).toEqual({ contextWindow: 1_048_576 });
    expect(descriptorLimits(descriptor({ maxTokens: 0 }))).toEqual({ maxOutputTokens: 65_536 });
    expect(descriptorLimits(descriptor({ maxTokens: 0, maxOutputTokens: 0 }))).toEqual({});
    expect(descriptorLimits(descriptor({ maxTokens: 16384, maxOutputTokens: 4096 }))).toEqual({ contextWindow: 16384, maxOutputTokens: 4096 });
  });
});

describe("descriptorDetails", () => {
  test("a plain text model", () => {
    expect(descriptorDetails(descriptor())).toEqual({ input: ["text"], reasoning: false, toolCall: true });
  });

  test("media flags and mime types add modalities", () => {
    expect(descriptorDetails(descriptor({ supportsImages: true, supportsVideo: true }))).toEqual({
      input: ["text", "image", "video"],
      reasoning: false,
      toolCall: true,
    });
    expect(
      descriptorDetails(
        descriptor({ supportsThinking: true, mimeTypes: ["image/png", "audio/mp3", "video/mp4", "application/pdf", "text/csv"] }),
      ),
    ).toEqual({ input: ["text", "image", "audio", "video", "pdf"], reasoning: true, toolCall: true });
  });

  test("the image, tab and chat families keep toolCall false", () => {
    expect(descriptorDetails(descriptor({ wireId: "gemini-3.1-flash-image" })).toolCall).toBe(false);
    expect(descriptorDetails(descriptor({ wireId: "tab_flash_lite_preview" })).toolCall).toBe(false);
    expect(descriptorDetails(descriptor({ wireId: "chat_20706" })).toolCall).toBe(false);
    expect(descriptorDetails(descriptor({ wireId: "gemini-3.6-flash-low" })).toolCall).toBe(true);
  });
});

describe("toModelInfo", () => {
  test("carries the core address, limits and details", () => {
    expect(
      toModelInfo(
        descriptor({ wireId: "gemini-3.6-flash-low", displayName: "Gemini 3.6 Flash (Low)", supportsImages: true, supportsThinking: true }),
        "relay-agy",
      ),
    ).toEqual({
      address: { provider: "relay-agy", model: "gemini-3.6-flash-low" },
      displayName: "Gemini 3.6 Flash (Low)",
      contextWindow: 1_048_576,
      maxOutputTokens: 65_536,
      details: { input: ["text", "image"], reasoning: true, toolCall: true },
    });
  });

  test("a model with no stated window keeps no limit", () => {
    expect(toModelInfo(descriptor({ maxTokens: 0, maxOutputTokens: 0 }), "relay-agy")).toEqual({
      address: { provider: "relay-agy", model: "model-x" },
      displayName: "Model X",
      details: { input: ["text"], reasoning: false, toolCall: true },
    });
  });
});
