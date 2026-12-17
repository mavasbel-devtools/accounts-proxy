// relay-agy thoughtSignature capture and replay (AGENTS.md §3 wire law 6).
//
// Provenance: the semantics are copied from the measured cell in this repository,
// `packages/provider-antigravity/src/domain/native-gemini.ts` `signCalls` (163–192) and `signedCalls` (411–420),
// because provider-relay-agy never imports another provider's domain. A response's `functionCall` part that carries
// a `thoughtSignature` is captured per call id; a replayed Gemini `functionCall` without a signature is signed from
// that store, and a call the store cannot sign is dropped together with its `functionResponse`, reported as
// `unsigned_function_call:<id>` in the caller's `dropped` list. A call the request already carries a signature for
// passes unchanged. Non-Gemini targets carry no signatures and pass unchanged.
//
// Pure: no I/O and no clock; the durable store is an outbound port the adapter implements.
import type { RelayContent, RelayPart } from "@accounts-proxy/provider-relay-agy/domain/relay-envelope.ts";
import { defaultFamilyOf } from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";

export type RelaySignature = { readonly id: string; readonly signature: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Every signed `functionCall` part of one public `GenerateContentResponse` (capture input). */
export function capturedSignatures(response: Record<string, unknown>): RelaySignature[] {
  const candidates = response["candidates"];
  const first = Array.isArray(candidates) && isObject(candidates[0]) ? candidates[0] : undefined;
  const content = first !== undefined && isObject(first["content"]) ? first["content"] : undefined;
  const parts = content?.["parts"];
  if (!Array.isArray(parts)) return [];
  return parts.flatMap((part: unknown) => {
    if (!isObject(part) || !isObject(part["functionCall"]) || typeof part["thoughtSignature"] !== "string") return [];
    const id = part["functionCall"]["id"];
    return typeof id === "string" ? [{ id, signature: part["thoughtSignature"] }] : [];
  });
}

/** Law 6 for Gemini models: sign a replayed call from the store, else drop the call and its response. */
export function signReplayedCalls(
  contents: readonly RelayContent[],
  modelWireId: string,
  signatures: Readonly<Record<string, string>>,
  dropped: string[],
): RelayContent[] {
  if (defaultFamilyOf(modelWireId) !== "gemini") return contents as RelayContent[];
  const unsignedIds = new Set<string>();
  const unsignedNames = new Set<string>();
  const signed = contents.map((content) => ({
    role: content.role,
    parts: content.parts.flatMap((part): RelayPart[] => {
      const call = part["functionCall"];
      if (!isObject(call) || typeof part["thoughtSignature"] === "string") return [part];
      const id = typeof call["id"] === "string" ? call["id"] : undefined;
      const cached = id === undefined ? undefined : Object.hasOwn(signatures, id) ? signatures[id] : undefined;
      if (cached !== undefined) return [{ ...part, thoughtSignature: cached }];
      if (id !== undefined) unsignedIds.add(id);
      else unsignedNames.add(call["name"] as string);
      dropped.push(`unsigned_function_call:${id ?? (call["name"] as string)}`);
      return [];
    }),
  }));
  if (unsignedIds.size === 0 && unsignedNames.size === 0) return signed;
  const kept = signed.map((content) => ({
    role: content.role,
    parts: content.parts.filter((part) => {
      const response = part["functionResponse"];
      if (!isObject(response)) return true;
      const id = typeof response["id"] === "string" ? response["id"] : undefined;
      return id !== undefined ? !unsignedIds.has(id) : !unsignedNames.has(response["name"] as string);
    }),
  }));
  return kept.filter((content) => content.parts.length > 0);
}
