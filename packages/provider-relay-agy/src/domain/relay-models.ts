// Port of the Antigravity `fetchAvailableModels` answer into relay-agy model descriptors, limits and family flags.
// The wire shape is the measured answer committed under `tests/fixtures/` (plugin-5c6f7c2 sample and the
// 2026-12-13 measured 18-model list). This module is a pure port of the prior art in
// `packages/provider-antigravity/src/domain/catalog.ts`; provider-relay-agy must not import another provider's
// domain, so the rules are carried here with provenance.
//
// Catalog-exact law (AGENTS.md §3): `thinkingBudget` is the list's number verbatim. It is never derived, clamped,
// defaulted, or conditioned on `supportsThinking`. Every other stated field is copied verbatim as well; a field the
// list does not state stays absent (descriptor) or 0 (the numeric limits the descriptor carries).
import type { Modality, ModelDetails } from "@accounts-proxy/core/domain/model-details.ts";
import type { ModelInfo, ProviderId } from "@accounts-proxy/core/domain/models.ts";

/** One listed model, catalog-exact. `thinkingBudget` is the value step 3's envelope builder writes verbatim. */
export type RelayModelDescriptor = {
  readonly wireId: string;
  readonly displayName: string;
  readonly maxTokens: number;
  readonly maxOutputTokens: number;
  readonly supportsImages: boolean;
  readonly supportsThinking: boolean;
  readonly supportsVideo: boolean;
  readonly thinkingBudget?: number;
  readonly minThinkingBudget?: number;
  readonly recommended: boolean;
  readonly tagTitle?: string;
  /** `labels.model_enum` placeholder (MODEL_PLACEHOLDER_Mxx); empty when the list states none. */
  readonly enumPlaceholder: string;
  readonly quota?: { readonly remainingFraction: number; readonly resetTime: string };
  readonly mimeTypes?: readonly string[];
};

export type RelayExcludedModel = {
  readonly wireId: string;
  readonly reason: "tab-completion" | "deprecated";
  /** The `newModelId` a deprecated entry names, when it names one. */
  readonly replacement?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const asNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const asString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

/** The list's own exclusions (wire law 9): tab-completion ids and deprecated ids, in listing order. */
export function excludedModelIds(raw: Readonly<Record<string, unknown>>): RelayExcludedModel[] {
  const out: RelayExcludedModel[] = [];
  const tab = raw["tabModelIds"];
  if (Array.isArray(tab)) for (const id of tab) if (typeof id === "string") out.push({ wireId: id, reason: "tab-completion" });
  const deprecated = raw["deprecatedModelIds"];
  if (isRecord(deprecated)) {
    for (const [wireId, meta] of Object.entries(deprecated)) {
      const replacement = isRecord(meta) ? asString(meta["newModelId"]) : undefined;
      out.push({ wireId, reason: "deprecated", ...(replacement !== undefined ? { replacement } : {}) });
    }
  }
  return out;
}

function quotaOf(value: unknown): RelayModelDescriptor["quota"] {
  if (!isRecord(value)) return undefined;
  const remainingFraction = asNumber(value["remainingFraction"]);
  const resetTime = asString(value["resetTime"]);
  return remainingFraction !== undefined && resetTime !== undefined ? { remainingFraction, resetTime } : undefined;
}

/** `{mimeTypes}` when the list marks at least one type true, else nothing (exact optional property). */
function mimeTypesOf(value: unknown): { readonly mimeTypes?: readonly string[] } {
  if (!isRecord(value)) return {};
  const types = Object.entries(value).flatMap(([type, on]) => (on === true ? [type] : []));
  return types.length > 0 ? { mimeTypes: types } : {};
}

/**
 * Every entry the list keeps, in listing order. A display name two entries share gets the wire id appended, so the
 * picker shows one row per model (the prior art's rule). The exclusions apply before the name census.
 */
export function toRelayDescriptors(raw: Readonly<Record<string, unknown>>): RelayModelDescriptor[] {
  const rawModels = raw["models"];
  const models: Readonly<Record<string, unknown>> = isRecord(rawModels) ? rawModels : {};
  const excluded = new Set(excludedModelIds(raw).map((e) => e.wireId));
  const entries = Object.entries(models)
    .filter((entry): entry is [string, Record<string, unknown>] => isRecord(entry[1]))
    .filter(([wireId]) => !excluded.has(wireId));
  const nameOf = (wireId: string, model: Record<string, unknown>): string => asString(model["displayName"]) ?? wireId;
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const [wireId, model] of entries) {
    const name = nameOf(wireId, model);
    if (seen.has(name)) shared.add(name);
    seen.add(name);
  }
  return entries.map(([wireId, model]) => {
    const baseName = nameOf(wireId, model);
    const displayName = shared.has(baseName) ? `${baseName} (${wireId})` : baseName;
    const thinkingBudget = asNumber(model["thinkingBudget"]);
    const minThinkingBudget = asNumber(model["minThinkingBudget"]);
    const tagTitle = asString(model["tagTitle"]);
    const quota = quotaOf(model["quotaInfo"]);
    return {
      wireId,
      displayName,
      maxTokens: asNumber(model["maxTokens"]) ?? 0,
      maxOutputTokens: asNumber(model["maxOutputTokens"]) ?? 0,
      supportsImages: model["supportsImages"] === true,
      supportsThinking: model["supportsThinking"] === true,
      supportsVideo: model["supportsVideo"] === true,
      ...(thinkingBudget !== undefined ? { thinkingBudget } : {}),
      ...(minThinkingBudget !== undefined ? { minThinkingBudget } : {}),
      recommended: model["recommended"] === true,
      ...(tagTitle !== undefined ? { tagTitle } : {}),
      enumPlaceholder: asString(model["model"]) ?? "",
      ...(quota !== undefined ? { quota } : {}),
      ...mimeTypesOf(model["supportedMimeTypes"]),
    };
  });
}

/** The core `ModelInfo` limits: each stated window verbatim, independent of the other (never dropped or clamped). */
export function descriptorLimits(d: RelayModelDescriptor): { readonly contextWindow?: number; readonly maxOutputTokens?: number } {
  return {
    ...(d.maxTokens > 0 ? { contextWindow: d.maxTokens } : {}),
    ...(d.maxOutputTokens > 0 ? { maxOutputTokens: d.maxOutputTokens } : {}),
  };
}

/**
 * Plan 2026-10-16 C3 family flags: text input, plus image (`supportsImages` or an `image/*` type), audio (an
 * `audio/*` type), video (`supportsVideo` or a `video/*` type) and pdf (`application/pdf`); reasoning is
 * `supportsThinking`. Tab, chat and image-generation families keep `toolCall: false`.
 */
export function descriptorDetails(d: RelayModelDescriptor): ModelDetails {
  const types = d.mimeTypes ?? [];
  const any = (prefix: string): boolean => types.some((type) => type.startsWith(prefix));
  const input: Modality[] = ["text"];
  if (d.supportsImages || any("image/")) input.push("image");
  if (any("audio/")) input.push("audio");
  if (d.supportsVideo || any("video/")) input.push("video");
  if (types.includes("application/pdf")) input.push("pdf");
  const isImageModel = d.wireId.endsWith("-image");
  const isTab = d.wireId.startsWith("tab_") || d.wireId.startsWith("chat_");
  return { input, reasoning: d.supportsThinking, toolCall: !isImageModel && !isTab };
}

/** The core `ModelInfo` a catalog lists for one descriptor. */
export function toModelInfo(d: RelayModelDescriptor, provider: ProviderId): ModelInfo {
  return {
    address: { provider, model: d.wireId },
    displayName: d.displayName,
    ...descriptorLimits(d),
    details: descriptorDetails(d),
  };
}
