// Unit tier: relay-signature.ts (capture + replay law 6) and its outbound adapter.
import { describe, expect, test } from "bun:test";
import { AntigravityStatePort } from "@accounts-proxy/provider-antigravity/ports/outbound/antigravity.ts";
import { RelayAgySignatureStore } from "@accounts-proxy/provider-relay-agy/adapters/outbound/relay-agy-signature.ts";
import type { RelayContent } from "@accounts-proxy/provider-relay-agy/domain/relay-envelope.ts";
import { capturedSignatures, signReplayedCalls } from "@accounts-proxy/provider-relay-agy/domain/relay-signature.ts";

const signedResponse = (signature: unknown, id: unknown): Record<string, unknown> => ({
  candidates: [{ content: { role: "model", parts: [{ functionRequest: true, functionCall: { name: "run", id }, thoughtSignature: signature }] } }],
});

describe("capturedSignatures", () => {
  test("collects every signed functionCall part with a string id", () => {
    const response = {
      candidates: [
        {
          content: {
            parts: [
              { functionCall: { id: "a", name: "run" }, thoughtSignature: "sig-a" },
              { functionCall: { id: "b", name: "run" }, thoughtSignature: "sig-b" },
              { functionCall: { id: "c", name: "run" } },
              { text: "no call" },
            ],
          },
        },
      ],
    };
    expect(capturedSignatures(response)).toEqual([
      { id: "a", signature: "sig-a" },
      { id: "b", signature: "sig-b" },
    ]);
  });

  test("a response with no candidate, no content, no parts array, or a non-object part yields nothing", () => {
    expect(capturedSignatures({})).toEqual([]);
    expect(capturedSignatures({ candidates: "not-an-array" })).toEqual([]);
    expect(capturedSignatures({ candidates: ["not-an-object"] })).toEqual([]);
    expect(capturedSignatures({ candidates: [{}] })).toEqual([]);
    expect(capturedSignatures({ candidates: [{ content: "not-an-object" }] })).toEqual([]);
    expect(capturedSignatures({ candidates: [{ content: { parts: "not-an-array" } }] })).toEqual([]);
    expect(capturedSignatures({ candidates: [{ content: { parts: [null, "x"] } }] })).toEqual([]);
  });

  test("a part without a functionCall object, without a string signature, or without a string id is not captured", () => {
    expect(capturedSignatures({ candidates: [{ content: { parts: [{ functionCall: "no" }] } }] })).toEqual([]);
    expect(capturedSignatures(signedResponse(7, "a"))).toEqual([]);
    expect(capturedSignatures(signedResponse("sig", 7))).toEqual([]);
    expect(capturedSignatures(signedResponse(undefined, undefined))).toEqual([]);
  });
});

const contents: readonly RelayContent[] = [
  { role: "user", parts: [{ text: "hi" }] },
  { role: "model", parts: [{ functionCall: { id: "call_1", name: "run", args: {} } }] },
  { role: "model", parts: [{ functionResponse: { id: "call_1", name: "run", response: { result: "ok" } } }] },
  { role: "model", parts: [{ functionCall: { name: "nameless" } }] },
  { role: "model", parts: [{ functionResponse: { name: "nameless", response: { result: "ok" } } }] },
];

describe("signReplayedCalls", () => {
  test("a non-Gemini target passes the contents unchanged and reports nothing", () => {
    const dropped: string[] = [];
    const same = signReplayedCalls(contents, "claude-sonnet", { call_1: "sig" }, dropped);
    expect(same).toBe(contents as RelayContent[]);
    expect(dropped).toEqual([]);
  });

  test("a replayed call is signed from the store; a call already signed passes unchanged", () => {
    const dropped: string[] = [];
    const input: readonly RelayContent[] = [
      { role: "model", parts: [{ functionCall: { id: "call_1", name: "run", args: {} } }] },
      { role: "model", parts: [{ functionCall: { id: "call_1", name: "run", args: {} }, thoughtSignature: "own" }] },
    ];
    const signed = signReplayedCalls(input, "gemini-4-hydrogen", { call_1: "cached" }, dropped);
    expect(signed[0]!.parts[0]).toEqual({ functionCall: { id: "call_1", name: "run", args: {} }, thoughtSignature: "cached" });
    expect(signed[1]!.parts[0]).toEqual({ functionCall: { id: "call_1", name: "run", args: {} }, thoughtSignature: "own" });
    expect(dropped).toEqual([]);
  });

  test("an unsigned call and its functionResponse are dropped, reported by id and by name", () => {
    const dropped: string[] = [];
    const signed = signReplayedCalls(contents, "gemini-4-hydrogen", {}, dropped);
    expect(signed).toEqual([
      { role: "user", parts: [{ text: "hi" }] },
    ] as RelayContent[]);
    expect(dropped).toEqual(["unsigned_function_call:call_1", "unsigned_function_call:nameless"]);
  });

  test("parts with no call and a response part that is not an object survive", () => {
    const dropped: string[] = [];
    const input: readonly RelayContent[] = [
      { role: "user", parts: [{ text: "hi" }, { inlineData: { mimeType: "image/png", data: "AA==" } }] },
      { role: "model", parts: [{ functionResponse: null }] },
    ];
    expect(signReplayedCalls(input, "gemini-4-hydrogen", {}, dropped)).toEqual(input as RelayContent[]);
    expect(dropped).toEqual([]);
  });

  test("a call unsigned by id alone drops its functionResponse (ids are reported)", () => {
    const dropped: string[] = [];
    const input: readonly RelayContent[] = [
      { role: "model", parts: [{ functionCall: { id: "call_1", name: "run", args: {} } }] },
      { role: "model", parts: [{ functionResponse: { id: "call_1", name: "run", response: { result: "ok" } } }] },
      { role: "user", parts: [{ text: "next" }] },
    ];
    expect(signReplayedCalls(input, "gemini-4-hydrogen", {}, dropped)).toEqual([{ role: "user", parts: [{ text: "next" }] }] as RelayContent[]);
    expect(dropped).toEqual(["unsigned_function_call:call_1"]);
  });

  test("a call unsigned by name alone drops its functionResponse (names are reported)", () => {
    const dropped: string[] = [];
    const input: readonly RelayContent[] = [
      { role: "model", parts: [{ functionCall: { name: "nameless", args: {} } }] },
      { role: "model", parts: [{ functionResponse: { name: "nameless", response: { result: "ok" } } }] },
      { role: "user", parts: [{ text: "next" }] },
    ];
    expect(signReplayedCalls(input, "gemini-4-hydrogen", {}, dropped)).toEqual([{ role: "user", parts: [{ text: "next" }] }] as RelayContent[]);
    expect(dropped).toEqual(["unsigned_function_call:nameless"]);
  });

  test("a functionResponse whose id is not unsigned survives a mixed drop", () => {
    const dropped: string[] = [];
    const input: readonly RelayContent[] = [
      { role: "model", parts: [{ functionCall: { id: "unsigned", name: "run", args: {} } }, { functionCall: { id: "cached", name: "run", args: {} } }] },
      { role: "model", parts: [{ functionResponse: { id: "unsigned", response: {} } }, { functionResponse: { id: "cached", response: {} } }, { functionResponse: { response: {} } }] },
    ];
    const signed = signReplayedCalls(input, "gemini-4-hydrogen", { cached: "sig" }, dropped);
    expect(signed[0]!.parts).toEqual([{ functionCall: { id: "cached", name: "run", args: {} }, thoughtSignature: "sig" }]);
    expect(signed[1]!.parts).toEqual([{ functionResponse: { id: "cached", response: {} } }, { functionResponse: { response: {} } }]);
    expect(dropped).toEqual(["unsigned_function_call:unsigned"]);
  });
});

class StubState extends AntigravityStatePort {
  saved: [string, string][] = [];
  async sessionId(): Promise<string> {
    return "42";
  }
  async signatures(): Promise<Record<string, string>> {
    return { call_1: "sig-1" };
  }
  async saveSignature(callId: string, signature: string): Promise<void> {
    this.saved.push([callId, signature]);
  }
}

describe("RelayAgySignatureStore", () => {
  test("delegates reads and writes to the per-install state store", async () => {
    const state = new StubState();
    const store = new RelayAgySignatureStore(state);
    expect(await store.signatures()).toEqual({ call_1: "sig-1" });
    await store.saveSignature("call_2", "sig-2");
    expect(state.saved).toEqual([["call_2", "sig-2"]]);
  });
});
