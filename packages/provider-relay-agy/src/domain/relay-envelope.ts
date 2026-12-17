// The relay-agy outbound (O) envelope builder, ported from the measured agy wire and from
// packages/provider-antigravity/src/domain/native-gemini.ts `innerRequest` (the vendor-accepted shape already in
// the repository). Pure: no I/O, no clock, no randomness.
//
// Measured control point (docs/reference/2026-12-13-12-42-client-relay-control-points.md):
//   O `v1internal GenerateContentRequest.ProtoReflect` @ 0x10099c010 — the model string becomes the caller's model,
//   the thinking budget is the catalog's number verbatim, and `tools.opencode.` is renamed to `tools.agy.` by the
//   caller of this builder (namespace-alias law; aliasing is applied at the seam, not here).
// Shape evidence: docs/reference/2026-12-13-12-42-client-relay-shapes/agy.json (VALID) and the captured inner request
// key order (`contents, systemInstruction, tools, toolConfig, labels, generationConfig, sessionId`).
//
// Catalog-exact law (AGENTS.md §3): the value written to `generationConfig.thinkingConfig.thinkingBudget` is the
// catalog's number verbatim; it is never derived, clamped or defaulted by this module.
import type { TrajectoryLabels } from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";

/** One Gemini part; translators (step 4) and the response reader move parts in this shape. */
export type RelayPart = Record<string, unknown>;
export type RelayContent = { readonly role: "user" | "model"; readonly parts: readonly RelayPart[] };
export type RelayTool = { readonly functionDeclarations: readonly Record<string, unknown>[] };
export type RelaySystemInstruction = { readonly role: "user"; readonly parts: readonly RelayPart[] };
export type RelayToolConfig = { readonly functionCallingConfig: Readonly<Record<string, unknown>> };

/** The inner `GenerateContentRequest` in the captured key order. */
export type RelayEnvelope = {
  readonly contents: readonly RelayContent[];
  readonly systemInstruction?: RelaySystemInstruction;
  readonly tools?: readonly RelayTool[];
  readonly toolConfig?: RelayToolConfig;
  readonly labels: TrajectoryLabels;
  readonly generationConfig: Readonly<Record<string, unknown>>;
  readonly sessionId: string;
};

export type EnvelopeInput = {
  readonly contents: readonly RelayContent[];
  readonly systemInstruction?: RelaySystemInstruction;
  readonly tools?: readonly RelayTool[];
  readonly toolConfig?: RelayToolConfig;
  /** The caller's generation config (always present: every translator builds one); `thinkingConfig.thinkingBudget` is overwritten from the catalog. */
  readonly generationConfig: Readonly<Record<string, unknown>>;
  /** Catalog-exact value; absent means the model states none (the key is then not written). */
  readonly thinkingBudget?: number;
  readonly labels: TrajectoryLabels;
  /** Signed int64 decimal string (never a number). */
  readonly sessionId: string;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * The catalog-exact thinking rule: with a budget, `thinkingConfig` carries it verbatim, and `includeThoughts`
 * keeps the caller's explicit value (default true, the captured IDE value). Without a budget the config is the
 * caller's own, byte-identical.
 */
export function withThinkingBudget(
  base: Readonly<Record<string, unknown>>,
  thinkingBudget: number | undefined,
): Record<string, unknown> {
  const config: Record<string, unknown> = { ...base };
  if (thinkingBudget === undefined) return config;
  const existing = config["thinkingConfig"];
  const thinking: Record<string, unknown> = isObject(existing) ? { ...existing } : {};
  thinking["includeThoughts"] = thinking["includeThoughts"] ?? true;
  thinking["thinkingBudget"] = thinkingBudget;
  config["thinkingConfig"] = thinking;
  return config;
}

/** Builds the inner request in the captured key order. */
export function buildEnvelope(input: EnvelopeInput): RelayEnvelope {
  return {
    contents: input.contents,
    ...(input.systemInstruction !== undefined ? { systemInstruction: input.systemInstruction } : {}),
    ...(input.tools !== undefined ? { tools: input.tools } : {}),
    ...(input.toolConfig !== undefined ? { toolConfig: input.toolConfig } : {}),
    labels: input.labels,
    generationConfig: withThinkingBudget(input.generationConfig, input.thinkingBudget),
    sessionId: input.sessionId,
  };
}
