// FreeAI's committed fallback catalog (design 2026-12-30-14-31-freeai-provider-architecture-tree.md, node FreeAiBuiltin).
// The three documented Auto routes from the captured llms text (Route ID table: 128,000 tokens each).
import type { GatewayModel } from "@accounts-proxy/provider-gateway/domain/gateway.ts";

/** The built-in FreeAI models: the three documented Auto routes (llms-full "Route ID" table). */
export const FREEAI_BUILTIN: readonly GatewayModel[] = [
  { id: "auto/coding:free", displayName: "auto/coding:free", contextWindow: 128000, formats: ["openai-chat"] },
  { id: "auto/chat:free", displayName: "auto/chat:free", contextWindow: 128000, formats: ["openai-chat"] },
  { id: "auto/reasoning:free", displayName: "auto/reasoning:free", contextWindow: 128000, formats: ["openai-chat"] },
];
