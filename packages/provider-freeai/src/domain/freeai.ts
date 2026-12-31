// FreeAI (https://www.freeai.com/api/v1) model rules (design 2026-12-30-14-31-freeai-provider-implementation-design.md).
// Pure: constants, paths and the model-list parser. The adapters do the I/O.
import type { Modality, ModelDetails } from "@accounts-proxy/core/domain/model-details.ts";
import type { ProviderId } from "@accounts-proxy/core/domain/models.ts";
import { asObject, firstString, gatewayModel, positiveInteger, type GatewayModel, type GatewaySpec } from "@accounts-proxy/provider-gateway/domain/gateway.ts";

const FREEAI_PROVIDER = "freeai" as unknown as ProviderId;

/** The FreeAI origin (capture: OpenAPI servers, `https://www.freeai.com/api/v1`). */
export const API_ORIGIN = "https://www.freeai.com";

/** The model list path under the API base (capture: OpenAPI `GET /models`). */
export const MODELS_PATH = "/models";

/** The FreeAI gateway spec: native OpenAI Chat Completions only, bearer key, `x-request-id` forwarded. */
export const FREEAI_SPEC: GatewaySpec = {
  provider: FREEAI_PROVIDER,
  apiBase: `${API_ORIGIN}/api/v1`,
  endpoints: { "openai-chat": { path: "/chat/completions" } },
  requestIdHeader: "x-request-id",
};

const flag = (value: unknown): boolean | undefined => (typeof value === "boolean" ? value : undefined);
const nonNegativeInteger = (value: unknown): number | undefined => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined);

/** The details FreeAI states: description and the documented capabilities; absent ones stay absent. */
function rowDetails(row: Readonly<Record<string, unknown>>): ModelDetails | undefined {
  const capabilities = asObject(row["capabilities"]);
  const description = firstString(row["description"]);
  const vision = flag(capabilities["vision"]);
  const input: readonly Modality[] | undefined = vision === undefined ? undefined : vision ? ["text", "image"] : ["text"];
  const toolCall = flag(capabilities["tool_calling"]);
  const structuredOutput = flag(capabilities["structured_output"]);
  const reasoning = flag(capabilities["reasoning"]);
  const details: ModelDetails = {
    ...(description !== undefined ? { description } : {}),
    ...(input !== undefined ? { input } : {}),
    ...(toolCall !== undefined ? { toolCall } : {}),
    ...(structuredOutput !== undefined ? { structuredOutput } : {}),
    ...(reasoning !== undefined ? { reasoning } : {}),
  };
  return Object.keys(details).length === 0 ? undefined : details;
}

/** Parse a FreeAI `/models` answer into gateway models; throws when the root is not `{data: [...]}`. */
export function parseModels(body: string): readonly GatewayModel[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new Error("freeai: model list is not valid JSON");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed) || !Array.isArray((parsed as Record<string, unknown>)["data"])) {
    throw new Error("freeai: model list is not an object with a data array");
  }
  const data = (parsed as Record<string, unknown>)["data"] as readonly unknown[];
  return data.flatMap((row) => {
    if (typeof row !== "object" || row === null || Array.isArray(row)) return [];
    const model = row as Record<string, unknown>;
    if (model["object"] !== "model" || model["free"] !== true) return [];
    const id = model["id"];
    if (typeof id !== "string" || id === "") return [];
    return [
      gatewayModel({
        id,
        displayName: firstString(model["name"]) ?? id,
        contextWindow: positiveInteger(model["context_length"]),
        maxOutputTokens: positiveInteger(model["max_output_tokens"]),
        createdSeconds: nonNegativeInteger(model["created"]),
        formats: ["openai-chat"],
        details: rowDetails(model),
      }),
    ];
  });
}
