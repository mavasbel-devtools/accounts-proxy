// Component tier: contract conformance against the contracts ledger
// (docs/design/2026-12-13-19-51-relay-agy-contracts.md). One case per ledger row, named after the row, plus the
// fixture verifier. The measured revision pair is agy 1.5.29 / digest e204d3bc…; a fixture that digests differently
// or names another revision is refused (mixed revisions never run, interface record).
//
// The conformance fixture carries the measured facts of
// docs/reference/2026-12-13-12-42-client-relay-control-points.md and its shape JSON
// docs/reference/2026-12-13-12-42-client-relay-shapes/agy.json, with the client digest. The 18-model list and the
// plugin sample stay in tests/fixtures (retained as contract conformance input by plan steps 3 and 5).
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { UnsupportedFeatureError } from "@accounts-proxy/core/domain/errors.ts";
import type { RawRequest } from "@accounts-proxy/core/domain/wire.ts";
import { FixedClock, MemoryLogger } from "@accounts-proxy/test-support/fakes.ts";
import { RelayAgyProvider } from "@accounts-proxy/provider-relay-agy/adapters/outbound/relay-agy-provider.ts";
import { applyForwardAliases, applyReverseAliases } from "@accounts-proxy/provider-relay-agy/domain/relay-alias.ts";
import { buildEnvelope, type RelayContent } from "@accounts-proxy/provider-relay-agy/domain/relay-envelope.ts";
import { capturedSignatures, signReplayedCalls } from "@accounts-proxy/provider-relay-agy/domain/relay-signature.ts";
import {
  descriptorDetails,
  toModelInfo,
  toRelayDescriptors,
  type RelayModelDescriptor,
} from "@accounts-proxy/provider-relay-agy/domain/relay-models.ts";
import { TrajectoryState, type TrajectoryLabels } from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";
import { translateAnswer, translateTurn, type AnswerSource, type TurnDraft } from "@accounts-proxy/provider-relay-agy/domain/relay-translate.ts";
import {
  RelayAgyCatalogPort,
  RelayAgyUpstreamPort,
  RelaySignatureStorePort,
  type RelayAgyListing,
  type RelayUpstreamInput,
} from "@accounts-proxy/provider-relay-agy/ports/outbound/relay-agy.ts";

const strict = { lossy: false } as const;

// ------------------------------------------------------------------ fixture and verifier

type Revision = { readonly client: string; readonly clientVersion: string; readonly clientDigest: string };

type Measured = {
  readonly textTurn: { readonly prompt: string; readonly answer: string; readonly controlAnswer: string; readonly roundTrips: number };
  readonly toolTurn: { readonly prompt: string; readonly answer: string; readonly callId: string; readonly roundTrips: number };
  readonly multiTool: { readonly roundTripsTwoCalls: number; readonly census: string };
  readonly effort: { readonly defaultAlias: string; readonly defaultLabel: string; readonly lowLabel: string; readonly lowAnswer: string };
  readonly media: { readonly hexPrefix: string; readonly mimeType: string; readonly roundTrips: number };
  readonly hits: {
    readonly outboundText: number;
    readonly outboundTool: number;
    readonly inboundText: number;
    readonly inboundTool: number;
    readonly perTripSignature: string;
  };
  readonly thinkingBudget: { readonly numericValue: string; readonly catalogBudgetsMillis: Record<string, number> };
  readonly alias: { readonly from: string; readonly to: string; readonly harness: string; readonly reverse: string };
};

type ConformanceFile = { readonly revision: Revision; readonly digest: string; readonly measured: Measured };

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8")) as unknown;

const conformance = readJson(join(import.meta.dir, "fixtures", "relay-agy-conformance.agy-1.5.29.json")) as ConformanceFile;
const measured = conformance.measured;

// Redacted, measured probe fixtures (Amendment A10). Each is the client's own runtime log, so the round-trip
// count is read from the HTTP seam (`v1internal:streamGenerateContent`) rather than copied from a record.
const measuredDir = join(import.meta.dir, "..", "fixtures", "measured");
const readMeasured = (name: string): string => readFileSync(join(measuredDir, name), "utf8");
const roundTripsIn = (log: string): number => (log.match(/v1internal:streamGenerateContent/g) ?? []).length;

/** The supported version pair: the ported parts were built from this measured binary revision. */
const SUPPORTED: Revision = {
  client: "agy",
  clientVersion: "1.5.29",
  clientDigest: "e204d3bc1360caa198236419345c16e4050f0da051baf70356b9775b4c147246",
};

const digestOf = (payload: Measured): string => createHash("sha256").update(JSON.stringify(payload)).digest("hex");

type Verification = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** Digest check first (a changed payload is refused), then the revision pair (mixed revisions are refused). */
function verifyFixture(fixture: { readonly revision: Revision; readonly digest: string; readonly measured: Measured }, supported: Revision): Verification {
  const computed = digestOf(fixture.measured);
  if (computed !== fixture.digest) {
    return { ok: false, reason: `digest mismatch: fixture ${fixture.digest} vs computed ${computed}` };
  }
  if (
    fixture.revision.client !== supported.client ||
    fixture.revision.clientVersion !== supported.clientVersion ||
    fixture.revision.clientDigest !== supported.clientDigest
  ) {
    return {
      ok: false,
      reason: `revision ${fixture.revision.client}@${fixture.revision.clientVersion}:${fixture.revision.clientDigest} is not the supported ${supported.client}@${supported.clientVersion}:${supported.clientDigest}`,
    };
  }
  return { ok: true };
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const labels: TrajectoryLabels = {
  last_step_index: "2",
  model_enum: "MODEL_PLACEHOLDER_M318",
  trajectory_id: "trajectory-uuid",
  used_claude: "false",
  used_claude_conservative: "false",
  used_non_gemini_model: "false",
};

const textContents: readonly RelayContent[] = [{ role: "user", parts: [{ text: measured.textTurn.prompt }] }];

describe("contract verifier", () => {
  test("the measured revision passes; a payload from another revision digests differently and is refused", () => {
    expect(verifyFixture(conformance, SUPPORTED)).toEqual({ ok: true });

    const tampered = clone(conformance) as { revision: Revision; digest: string; measured: Measured };
    (tampered.measured.textTurn as { answer: string }).answer = "Hello! How can I help you today?";
    const digestRefusal = verifyFixture(tampered, SUPPORTED);
    expect(digestRefusal.ok).toBe(false);
    expect(digestRefusal.ok ? "" : digestRefusal.reason).toContain("digest mismatch");

    const otherRevision = clone(conformance) as { revision: Revision; digest: string; measured: Measured };
    otherRevision.revision = { client: "agy", clientVersion: "1.5.30", clientDigest: "7cd27f5a" };
    otherRevision.digest = digestOf(otherRevision.measured);
    const revisionRefusal = verifyFixture(otherRevision, SUPPORTED);
    expect(revisionRefusal.ok).toBe(false);
    expect(revisionRefusal.ok ? "" : revisionRefusal.reason).toContain("agy@1.5.30:7cd27f5a");
    expect(revisionRefusal.ok ? "" : revisionRefusal.reason).toContain("agy@1.5.29:e204d3bc1360caa198236419345c16e4050f0da051baf70356b9775b4c147246");
  });

  test("committed measured fixtures carry no personal identifier", () => {
    const email = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
    const uuid = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/;
    for (const name of ["probe3.log", "probe4.log", "probe5.log", "probe6.log", "probe7.log"]) {
      const text = readMeasured(name);
      expect(text).not.toMatch(email);
      expect(text).not.toMatch(uuid);
    }
  });
});

describe("contracts ledger rows", () => {
  test("ledger row 1 — Ported GenerateContent envelope for a text turn", () => {
    const draft = translateTurn("gemini", { contents: textContents }, strict);
    const envelope = buildEnvelope({ contents: draft.contents, generationConfig: draft.generationConfig, labels, sessionId: "42" });
    expect(Object.keys(envelope)).toEqual(["contents", "labels", "generationConfig", "sessionId"]);
    expect(envelope.contents).toEqual(textContents);

    expect(measured.textTurn.roundTrips).toBe(1);
  });

  test("ledger row 2 — Ported envelope with `thinkingBudget`", () => {
    const sample = readJson(join(import.meta.dir, "..", "fixtures", "fetch-available-models.sample.json")) as Record<string, unknown>;
    const descriptors = toRelayDescriptors(sample);
    const low = descriptors.find((d) => d.wireId === "gemini-3.6-flash-low")!;
    const tiered = descriptors.find((d) => d.wireId === "gemini-3.7-flash-tiered")!;
    expect(low.thinkingBudget).toBe(measured.thinkingBudget.catalogBudgetsMillis["gemini-3.6-flash-low"]!);
    expect(tiered.thinkingBudget).toBe(measured.thinkingBudget.catalogBudgetsMillis["gemini-3.7-flash-tiered"]!);
    const lowBudget = low.thinkingBudget!;
    const tieredBudget = tiered.thinkingBudget!;

    const lowEnvelope = buildEnvelope({
      contents: textContents,
      generationConfig: { thinkingConfig: { includeThoughts: false, thinkingBudget: 999 } },
      thinkingBudget: lowBudget,
      labels,
      sessionId: "42",
    });
    expect(lowEnvelope.generationConfig).toEqual({ thinkingConfig: { includeThoughts: false, thinkingBudget: 1000 } });
    const tieredEnvelope = buildEnvelope({ contents: textContents, generationConfig: {}, thinkingBudget: tieredBudget, labels, sessionId: "42" });
    expect((tieredEnvelope.generationConfig["thinkingConfig"] as Record<string, unknown>)["thinkingBudget"]).toBe(-1);

    // Row 2 stays recorded-facts, not byte-proven: the committed memdump.bin is the 512-byte message header only
    // (`agy-turn.md` "Byte boundary"), so no artifact carries the numeric proto bytes. The fixture proves their
    // absence; the catalog number (agy.json) is the source, verified above.
    const memdump = readFileSync(join(measuredDir, "memdump.bin")).toString("latin1");
    expect(memdump).not.toContain("thinkingBudget");
    expect(memdump).not.toContain("thinking_config");
    expect(measured.thinkingBudget.numericValue).toBe("unknown: proto bytes not dumped");
  });

  test("ledger row 3 — Ported trajectory labels + requestId + step counter", () => {
    const uuids = ["trajectory-uuid", "execution-uuid", "third-uuid", "fourth-uuid"];
    const state = new TrajectoryState({
      sessionUuid: "session-uuid",
      sessionId: "42",
      uuid: () => uuids.shift() ?? "exhausted-uuid",
      now: () => 1_700_000_000_000,
    });
    const user = { role: "user" as const, text: "Say hello" };
    const first = state.begin("gemini-4-hydrogen", "MODEL_PLACEHOLDER_M318", [user]);
    expect(first.requestId).toBe("agent/session-uuid/1700000000000/trajectory-uuid/3");
    expect(first.requestId.split("/")).toHaveLength(5);
    expect(first.labels).toEqual(labels);
    expect(Object.keys(first.labels)).toEqual([
      "last_step_index",
      "model_enum",
      "trajectory_id",
      "used_claude",
      "used_claude_conservative",
      "used_non_gemini_model",
    ]);

    state.complete();
    const second = state.begin("gemini-4-hydrogen", "MODEL_PLACEHOLDER_M318", [user, { role: "assistant", text: "Hello to you!" }]);
    expect(second.labels.last_step_index).toBe("5");
    expect(second.labels.trajectory_id).toBe(first.labels.trajectory_id);
    expect(Object.keys(second.labels)[0]).toBe("last_execution_id");

    state.complete();
    const third = state.begin("gemini-4-hydrogen", "MODEL_PLACEHOLDER_M318", [user, { role: "assistant", text: "Hello to you!" }, user]);
    expect(third.labels.last_step_index).toBe("7");
    expect(third.requestId.endsWith("/8")).toBe(true);
    expect(measured.hits.perTripSignature).toBe("4 v1_req hits + 14 v1_resp hits per GenerateContent round trip");

    // Cadence byte-proven from the committed probe logs: the minimal turn is exactly one GenerateContent round
    // trip and carries a trajectory id (redacted). The label set itself stays recorded-facts (the client log does
    // not serialize the labels; they are the contract held by relay-trajectory.ts).
    const probe3 = readMeasured("probe3.log");
    expect(roundTripsIn(probe3)).toBe(1);
    expect(roundTripsIn(probe3)).toBe(measured.textTurn.roundTrips);
    expect(probe3).toContain("trajectory_id:<redacted:uuid>");
    const probe4 = readMeasured("probe4.log");
    expect(roundTripsIn(probe4)).toBe(measured.toolTurn.roundTrips);
  });

  test("ledger row 4 — Ported `thoughtSignature` capture/replay", () => {
    const callId = measured.toolTurn.callId;
    const signature = "sig-measured-call";
    const answerResponse = {
      candidates: [{ content: { role: "model", parts: [{ functionCall: { id: callId, name: "run_command", args: {} }, thoughtSignature: signature }] } }],
    };
    expect(capturedSignatures(answerResponse)).toEqual([{ id: callId, signature }]);

    const withCall: readonly RelayContent[] = [
      { role: "user", parts: [{ text: measured.toolTurn.prompt }] },
      { role: "model", parts: [{ functionCall: { id: callId, name: "run_command", args: {} } }] },
      { role: "model", parts: [{ functionResponse: { id: callId, name: "run_command", response: { result: measured.toolTurn.answer } } }] },
    ];
    const replayDropped: string[] = [];
    const signed = signReplayedCalls(withCall, "gemini-4-hydrogen", { [callId]: signature }, replayDropped);
    expect(signed[1]!.parts[0]).toEqual({ functionCall: { id: callId, name: "run_command", args: {} }, thoughtSignature: signature });
    expect(replayDropped).toEqual([]);

    const unsignedDropped: string[] = [];
    const unsigned = signReplayedCalls(withCall, "gemini-4-hydrogen", {}, unsignedDropped);
    expect(unsigned).toEqual([{ role: "user", parts: [{ text: measured.toolTurn.prompt }] }]);
    expect(unsignedDropped).toEqual([`unsigned_function_call:${callId}`]);
    expect(measured.toolTurn.roundTrips).toBe(2);
    expect(measured.hits.outboundTool).toBe(measured.toolTurn.roundTrips * 4);
    expect(measured.hits.inboundTool).toBe(measured.toolTurn.roundTrips * 14);
    expect(measured.hits.perTripSignature).toBe("4 v1_req hits + 14 v1_resp hits per GenerateContent round trip");
  });

  test("ledger row 5 — Ported tool-call envelope (sequential + multi)", () => {
    const body = {
      messages: [
        { role: "user", content: measured.toolTurn.prompt },
        { role: "assistant", content: [{ type: "tool_use", id: measured.toolTurn.callId, name: "run_command", input: { CommandLine: "ls /tmp | head -3" } }] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: measured.toolTurn.callId, content: measured.toolTurn.answer }] },
        { role: "assistant", content: [{ type: "tool_use", id: "call_2", name: "run_command", input: { CommandLine: "head" } }] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "call_2", content: "ok" }] },
      ],
    };
    const draft = translateTurn("anthropic-messages", body, strict);
    expect(draft.contents[1]).toEqual({
      role: "model",
      parts: [{ functionCall: { id: measured.toolTurn.callId, name: "run_command", args: { CommandLine: "ls /tmp | head -3" } } }],
    });
    expect(draft.contents[2]).toEqual({
      role: "model",
      parts: [{ functionResponse: { id: measured.toolTurn.callId, name: "run_command", response: { result: measured.toolTurn.answer } } }],
    });
    expect(draft.contents[3]).toEqual({
      role: "model",
      parts: [{ functionCall: { id: "call_2", name: "run_command", args: { CommandLine: "head" } } }],
    });
    expect(draft.contents[4]).toEqual({
      role: "model",
      parts: [{ functionResponse: { id: "call_2", name: "run_command", response: { result: "ok" } } }],
    });
    expect(draft.turns.filter((turn) => turn.role === "tool")).toHaveLength(2);
    expect(measured.toolTurn.roundTrips).toBe(2);
    expect(measured.multiTool.roundTripsTwoCalls).toBe(2 + 1);
    expect(measured.multiTool.census).toBe("12/42");

    // Census byte-proven from probe6.log: the two-call turn makes exactly three GenerateContent round trips,
    // and the recorded 4/14 per-trip signature is linear, so 3 * 4 / 3 * 14 = 12/42.
    const trips = roundTripsIn(readMeasured("probe6.log"));
    expect(trips).toBe(3);
    expect(trips).toBe(measured.multiTool.roundTripsTwoCalls);
    expect(`${trips * measured.hits.outboundText}/${trips * measured.hits.inboundText}`).toBe(measured.multiTool.census);
  });

  test("ledger row 6 — Ported media envelope", () => {
    const body = {
      messages: [
        {
          role: "user",
          content: [{ type: "image", source: { type: "base64", media_type: measured.media.mimeType, data: `${measured.media.hexPrefix}00010A1A` } }],
        },
      ],
    };
    const draft = translateTurn("anthropic-messages", body, strict);
    const part = draft.contents[0]!.parts[0] as { inlineData: { mimeType: string; data: string } };
    expect(part.inlineData.mimeType).toBe(measured.media.mimeType);
    expect(part.inlineData.data.startsWith(measured.media.hexPrefix)).toBe(true);
    expect(measured.media.roundTrips).toBe(2);

    // Round-trip count byte-proven from probe7.log (two GenerateContent calls for the media turn). The PNG header
    // bytes 89504E47 are not carried by any committed artifact (only `agy-turn.md` records them), so the hex prefix
    // stays a recorded fact and the probe is cited for the round-trip shape it does carry.
    const probe7 = readMeasured("probe7.log");
    expect(roundTripsIn(probe7)).toBe(2);
    expect(roundTripsIn(probe7)).toBe(measured.media.roundTrips);
    expect(probe7).not.toContain("89504E47");
  });

  test("ledger row 7 — Ported `fetchAvailableModels` list", () => {
    const raw = readJson(join(import.meta.dir, "..", "fixtures", "fetch-available-models.measured-18.json")) as Record<string, unknown>;
    const expected = readJson(join(import.meta.dir, "..", "fixtures", "measured-18.descriptors.json")) as RelayModelDescriptor[];
    const mapped = toRelayDescriptors(raw);
    expect(mapped).toEqual(expected);
    expect(mapped).toHaveLength(18);
    const names = mapped.map((d) => d.wireId);
    expect(names).toContain("gemini-3.1-flash-image");
    expect(names).toContain("tab_flash_lite_preview");
    expect(descriptorDetails(mapped.find((d) => d.wireId === "gemini-3.1-flash-image")!).toolCall).toBe(false);
    expect(descriptorDetails(mapped.find((d) => d.wireId === "tab_flash_lite_preview")!).toolCall).toBe(false);
    expect(mapped.every((d) => toModelInfo(d, "relay-agy").address.provider === "relay-agy")).toBe(true);
  });

  test("ledger row 8 — Binary input with `tools.opencode.` + `tools.agy.`", () => {
    const legacy = "tools.opencode.session_move";
    const already = "tools.agy.session_list";
    const payload = { tools: [{ functionDeclarations: [{ name: legacy }, { name: already }] }] };
    const collisions: string[] = [];
    const forwarded = applyForwardAliases(payload, (entry) => collisions.push(entry));
    const forwardedText = JSON.stringify(forwarded);
    expect(measured.alias.harness).toBe("zero skips, both namespaces replaced");
    expect(forwardedText).not.toContain("tools.opencode.");
    expect(forwardedText).toContain("tools.agy.session_move");
    expect(forwardedText).toContain(already);
    expect(collisions).toEqual([]);

    const collisionPayload = { tools: [{ functionDeclarations: [{ name: "tools.opencode.session_move" }, { name: "tools.agy.session_move" }] }] };
    const kept: string[] = [];
    const collided = applyForwardAliases(collisionPayload, (entry) => kept.push(entry));
    expect(kept).toEqual(["tools.opencode.session_move"]);
    expect(JSON.stringify(collided)).toContain("tools.opencode.session_move");
    expect((JSON.stringify(collided).match(/tools\.agy\.session_move/g) ?? [])).toHaveLength(1);

    expect(measured.alias.reverse).toBe("answers restored to tools.opencode.");
    expect(JSON.stringify(applyReverseAliases(forwarded))).toContain(legacy);
  });

  test("ledger row 9 — Messages/Chat/Responses translation of the above", () => {
    const answerResponse = {
      candidates: [{ content: { role: "model", parts: [{ text: "Calling" }, { functionCall: { id: "call_9", name: "run", args: { cmd: "ls" } } }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 11, candidatesTokenCount: 7, totalTokenCount: 18 },
      responseId: "resp_1",
    };
    const geminiContents: readonly RelayContent[] = [
      { role: "user", parts: [{ text: "List files" }] },
      { role: "model", parts: [{ text: "Calling" }, { functionCall: { id: "call_9", name: "run", args: { cmd: "ls" } } }] },
      { role: "model", parts: [{ functionResponse: { id: "call_9", name: "run", response: { result: "a b" } } }] },
    ];
    const tools = [{ functionDeclarations: [{ name: "run", description: "run", parameters: { type: "object" } }] }];
    const generation = { maxOutputTokens: 1024, temperature: 0.2, topP: 0.9 };
    const messagesBody = {
      system: "Be brief.",
      messages: [
        { role: "user", content: "List files" },
        { role: "assistant", content: [{ type: "text", text: "Calling" }, { type: "tool_use", id: "call_9", name: "run", input: { cmd: "ls" } }] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "call_9", content: "a b" }] },
      ],
      max_tokens: 1024,
      temperature: 0.2,
      top_p: 0.9,
      tools: [{ name: "run", description: "run", input_schema: { type: "object" } }],
      tool_choice: { type: "auto" },
    };
    const chatBody = {
      messages: [
        { role: "system", content: "Be brief." },
        { role: "user", content: "List files" },
        { role: "assistant", content: "Calling", tool_calls: [{ id: "call_9", type: "function", function: { name: "run", arguments: '{"cmd":"ls"}' } }] },
        { role: "tool", tool_call_id: "call_9", content: "a b" },
      ],
      max_tokens: 1024,
      temperature: 0.2,
      top_p: 0.9,
      tools: [{ type: "function", function: { name: "run", description: "run", parameters: { type: "object" } } }],
      tool_choice: "auto",
    };
    const responsesBody = {
      instructions: "Be brief.",
      input: [
        { type: "message", role: "user", content: "List files" },
        { type: "message", role: "assistant", content: [{ type: "output_text", text: "Calling" }] },
        { type: "function_call", call_id: "call_9", name: "run", arguments: '{"cmd":"ls"}' },
        { type: "function_call_output", call_id: "call_9", output: "a b" },
      ],
      max_output_tokens: 1024,
      temperature: 0.2,
      top_p: 0.9,
      store: false,
      tools: [{ type: "function", name: "run", description: "run", parameters: { type: "object" } }],
      tool_choice: "auto",
    };
    const geminiBody = {
      contents: geminiContents,
      systemInstruction: { role: "user", parts: [{ text: "Be brief." }] },
      tools,
      toolConfig: { functionCallingConfig: { mode: "AUTO" } },
      generationConfig: generation,
    };
    const parity = (draft: TurnDraft): void => {
      expect(draft.contents).toEqual(geminiContents);
      expect(draft.systemInstruction).toEqual({ role: "user", parts: [{ text: "Be brief." }] });
      expect(draft.tools).toEqual(tools);
      expect(draft.toolConfig).toEqual({ functionCallingConfig: { mode: "AUTO" } });
      expect(draft.generationConfig).toEqual(generation);
    };
    parity(translateTurn("anthropic-messages", messagesBody, strict));
    parity(translateTurn("openai-chat", chatBody, strict));
    parity(translateTurn("openai-responses", responsesBody, strict));
    parity(translateTurn("gemini", geminiBody, strict));

    const source: AnswerSource = { model: "gemini-4-hydrogen", id: "resp_1", createdAt: 1_700_000_000, response: answerResponse };
    const messages = translateAnswer("anthropic-messages", source) as { content: Record<string, unknown>[] };
    const chat = translateAnswer("openai-chat", source) as { choices: { message: Record<string, unknown> }[] };
    const responses = translateAnswer("openai-responses", source) as { output: Record<string, unknown>[] };
    expect(messages.content).toEqual([
      { type: "text", text: "Calling" },
      { type: "tool_use", id: "call_9", name: "run", input: { cmd: "ls" } },
    ]);
    expect(chat.choices[0]!.message["content"]).toBe("Calling");
    expect((chat.choices[0]!.message["tool_calls"] as Record<string, unknown>[])[0]).toMatchObject({ id: "call_9" });
    expect(responses.output[0]).toEqual({ type: "message", role: "assistant", content: [{ type: "output_text", text: "Calling" }] });
    expect(responses.output[1]).toEqual({ type: "function_call", id: "call_9", call_id: "call_9", name: "run", arguments: '{"cmd":"ls"}' });
  });

  test("ledger row 10 — Untranslatable field", async () => {
    class FakeCatalog extends RelayAgyCatalogPort {
      async listing(): Promise<RelayAgyListing> {
        return { source: "live", descriptors: [descriptor()] };
      }
      async refresh(): Promise<RelayAgyListing> {
        return this.listing();
      }
      async descriptor(wireId: string): Promise<RelayModelDescriptor | undefined> {
        return wireId === descriptor().wireId ? descriptor() : undefined;
      }
    }
    class FakeUpstream extends RelayAgyUpstreamPort {
      calls = 0;
      async *stream(_input: RelayUpstreamInput): AsyncIterable<Record<string, unknown>> {
        this.calls += 1;
      }
    }
    const upstream = new FakeUpstream();
    const provider = new RelayAgyProvider(new FakeCatalog(), upstream, new FakeSignatures(), new FixedClock(), new MemoryLogger());
    const request: RawRequest = {
      format: "anthropic-messages",
      path: "/v1/messages",
      query: {},
      headers: {},
      body: JSON.stringify({
        model: "relay-agy/gemini-3.6-flash-low",
        max_tokens: 10,
        messages: [{ role: "user", content: "hi" }],
        metadata: { user_id: "u" },
      }),
      lossy: false,
      signal: undefined,
    };
    const error = await provider.passthrough("gemini-3.6-flash-low", request).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UnsupportedFeatureError);
    expect((error as UnsupportedFeatureError).features).toContain("metadata");
    expect(upstream.calls).toBe(0);
  });
});

class FakeSignatures extends RelaySignatureStorePort {
  store: Record<string, string> = {};
  async signatures(): Promise<Record<string, string>> {
    return this.store;
  }
  async saveSignature(callId: string, signature: string): Promise<void> {
    this.store[callId] = signature;
  }
}

const descriptor = (overrides: Partial<RelayModelDescriptor> = {}): RelayModelDescriptor => ({  wireId: "gemini-3.6-flash-low",
  displayName: "Gemini 3.6 Flash",
  maxTokens: 1_048_576,
  maxOutputTokens: 65_536,
  supportsImages: true,
  supportsThinking: true,
  supportsVideo: false,
  thinkingBudget: measured.thinkingBudget.catalogBudgetsMillis["gemini-3.6-flash-low"]!,
  recommended: true,
  enumPlaceholder: "MODEL_PLACEHOLDER_M73",
  ...overrides,
});
