// Component tier: RelayAgyProvider — one scenario per use case (chat text, tool turn, refusal, 503, upstream 429
// passthrough) plus the negatives (malformed input, missing access, failing dependency) and the Gemini answers.
import { describe, expect, test } from "bun:test";
import { InvalidRequestError, ProviderAuthRequiredError, ProviderDisabledError, QuotaExhaustedError, UnknownModelError, UnsupportedFeatureError, UpstreamError } from "@accounts-proxy/core/domain/errors.ts";
import type { ModelsSource } from "@accounts-proxy/core/domain/models.ts";
import { readAll, type RawRequest } from "@accounts-proxy/core/domain/wire.ts";
import { FixedClock, MemoryLogger } from "@accounts-proxy/test-support/fakes.ts";
import type { RelayModelDescriptor } from "@accounts-proxy/provider-relay-agy/domain/relay-models.ts";
import type { TrajectorySnapshot } from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";
import { RelayAgyProvider } from "@accounts-proxy/provider-relay-agy/adapters/outbound/relay-agy-provider.ts";
import { RelayAgyCatalogPort, RelayAgyUpstreamPort, RelaySignatureStorePort, type RelayAgyListing, type RelayUpstreamInput } from "@accounts-proxy/provider-relay-agy/ports/outbound/relay-agy.ts";

const descriptor = (overrides: Partial<RelayModelDescriptor> = {}): RelayModelDescriptor => ({
  wireId: "gemini-3.6-flash-low",
  displayName: "Gemini 3.6 Flash",
  maxTokens: 1_048_576,
  maxOutputTokens: 65_536,
  supportsImages: false,
  supportsThinking: true,
  supportsVideo: false,
  thinkingBudget: 2048,
  recommended: false,
  enumPlaceholder: "MODEL_PLACEHOLDER_M73",
  ...overrides,
});

class FakeCatalog extends RelayAgyCatalogPort {
  source: ModelsSource = "live";
  descriptors: RelayModelDescriptor[] = [descriptor()];
  descriptorError: Error | undefined;
  descriptorCalls: string[] = [];
  refreshes = 0;
  async listing(): Promise<RelayAgyListing> {
    return { source: this.source, descriptors: this.descriptors };
  }
  async refresh(): Promise<RelayAgyListing> {
    this.refreshes += 1;
    return this.listing();
  }
  async descriptor(wireId: string): Promise<RelayModelDescriptor | undefined> {
    this.descriptorCalls.push(wireId);
    if (this.descriptorError !== undefined) throw this.descriptorError;
    return this.descriptors.find((d) => d.wireId === wireId);
  }
}

class FakeUpstream extends RelayAgyUpstreamPort {
  inputs: RelayUpstreamInput[] = [];
  responses: Record<string, unknown>[] = [];
  error: unknown;
  throwAfterFirst = false;
  async *stream(input: RelayUpstreamInput): AsyncIterable<Record<string, unknown>> {
    this.inputs.push(input);
    let count = 0;
    for (const response of this.responses) {
      yield response;
      count += 1;
      if (this.throwAfterFirst && count === 1) throw this.error;
    }
    if (!this.throwAfterFirst && this.error !== undefined) throw this.error;
  }
}

class FakeSignatures extends RelaySignatureStorePort {
  store: Record<string, string> = {};
  saves: string[] = [];
  fail = false;
  async signatures(): Promise<Record<string, string>> {
    return this.store;
  }
  async saveSignature(callId: string, signature: string): Promise<void> {
    if (this.fail) throw new Error("store down");
    this.saves.push(callId);
    this.store[callId] = signature;
  }
}

const snapshot = (): TrajectorySnapshot => ({
  requestId: "agent/session/1700000000000/traj/3",
  sessionId: "42",
  labels: {
    last_step_index: "2",
    model_enum: "MODEL_PLACEHOLDER_M73",
    trajectory_id: "traj",
    used_claude: "false",
    used_claude_conservative: "false",
    used_non_gemini_model: "false",
  },
});

const make = (catalog = new FakeCatalog(), upstream = new FakeUpstream()) => {
  const signatures = new FakeSignatures();
  const logger = new MemoryLogger();
  return {
    catalog,
    upstream,
    logger,
    signatures,
    provider: new RelayAgyProvider(catalog, upstream, signatures, new FixedClock(), logger),
  };
};

const raw = (overrides: Partial<RawRequest> = {}): RawRequest => ({
  format: "openai-chat",
  path: "/v1/chat/completions",
  query: {},
  headers: {},
  body: JSON.stringify({ model: "relay-agy/gemini-3.6-flash-low", messages: [{ role: "user", content: "hi" }] }),
  lossy: false,
  signal: undefined,
  ...overrides,
});

const answer = (text: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  responseId: "resp-1",
  candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }],
  usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2, totalTokenCount: 5 },
  ...extra,
});

const bodyOf = async (response: { body: AsyncIterable<Uint8Array> }): Promise<Record<string, unknown>> =>
  JSON.parse(await readAll(response.body)) as Record<string, unknown>;

describe("RelayAgyProvider identity and catalog", () => {
  test("all four caller formats are native; models and refreshModels map the ported listing", async () => {
    const { catalog, provider } = make();
    expect(provider.id).toBe("relay-agy");
    expect(await provider.nativeFormats("anything")).toEqual(new Set(["anthropic-messages", "openai-chat", "openai-responses", "gemini"]));
    const models = await provider.models();
    expect(models.provider).toBe("relay-agy");
    expect(models.source).toBe("live");
    expect(models.models).toEqual([
      {
        address: { provider: "relay-agy", model: "gemini-3.6-flash-low" },
        displayName: "Gemini 3.6 Flash",
        contextWindow: 1_048_576,
        maxOutputTokens: 65_536,
        details: { input: ["text"], reasoning: true, toolCall: true },
      },
    ]);
    catalog.source = "cache";
    expect((await provider.refreshModels()).source).toBe("cache");
    expect(catalog.refreshes).toBe(1);
  });
});

describe("RelayAgyProvider answers", () => {
  test("chat text: an OpenAI Chat turn is translated, sent through the ported envelope and answered in Chat shape", async () => {
    const { upstream, provider } = make();
    upstream.responses = [answer("Hello")];
    const response = await provider.passthrough("gemini-3.6-flash-low", raw());
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toBe("application/json");
    expect(await bodyOf(response)).toEqual({
      id: "resp-1",
      object: "chat.completion",
      created: 1_800_000_000,
      model: "gemini-3.6-flash-low",
      choices: [{ index: 0, message: { role: "assistant", content: "Hello" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
    });
    const body = upstream.inputs[0]!.build(snapshot());
    expect(body).toEqual({
      contents: [{ role: "user", parts: [{ text: "hi" }] }],
      labels: snapshot().labels,
      generationConfig: { thinkingConfig: { includeThoughts: true, thinkingBudget: 2048 } },
      sessionId: "42",
    });
  });

  test("tool turn: a Chat tool call answer becomes tool_calls with the declared tool aliased toward Google", async () => {
    const { upstream, provider, signatures } = make();
    upstream.responses = [
      { responseId: "resp-2", candidates: [{ content: { role: "model", parts: [{ functionCall: { id: "ap_call_1", name: "tools.opencode.session_move", args: { id: 1 } }, thoughtSignature: "sig-1" }] }, finishReason: "STOP" }] },
    ];
    const response = await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({
        body: JSON.stringify({
          model: "relay-agy/gemini-3.6-flash-low",
          messages: [{ role: "user", content: "move" }],
          tools: [{ type: "function", function: { name: "tools.opencode.session_move", description: "move", parameters: { type: "object" } } }],
        }),
      }),
    );
    const body = await bodyOf(response);
    expect((body["choices"] as Record<string, unknown>[])[0]).toMatchObject({
      finish_reason: "tool_calls",
      message: { tool_calls: [{ id: "ap_call_1", type: "function", function: { name: "tools.opencode.session_move", arguments: '{"id":1}' } }] },
    });
    const request = upstream.inputs[0]!.build(snapshot());
    expect(JSON.stringify(request["tools"])).toContain("tools.agy.session_move");
    expect(JSON.stringify(request["tools"])).not.toContain("tools.opencode.session_move");
    expect(signatures.saves).toEqual(["ap_call_1"]);
  });

  test("a clean turn sends no x-proxy-dropped header: an empty drop list is not a lossy report [feature=relay-agy-chat-turn use-case=uc-untranslatable-refusal tier=component polarity=positive]", async () => {
    const { upstream, provider } = make();
    upstream.responses = [answer("ok")];
    const response = await provider.passthrough("gemini-3.6-flash-low", raw());
    expect(response.status).toBe(200);
    expect(response.headers["x-proxy-dropped"]).toBeUndefined();
  });

  test("a declared tool set sends the toolConfig the translator derived through the alias seam", async () => {
    const { upstream, provider } = make();
    upstream.responses = [answer("ok")];
    await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({
        body: JSON.stringify({
          model: "relay-agy/gemini-3.6-flash-low",
          messages: [{ role: "user", content: "move" }],
          tools: [{ type: "function", function: { name: "run", description: "move", parameters: { type: "object" } } }],
        }),
      }),
    );
    expect(upstream.inputs[0]!.build(snapshot())["toolConfig"]).toEqual({ functionCallingConfig: { mode: "VALIDATED" } });
  });

  // The merged Gemini answer treats a candidate only when it is a non-null, non-array object: a null or array
  // candidate passes through untouched rather than being read as a record.
  test("a null or array candidate is not read as a candidate record", async () => {
    const withNull = make();
    withNull.upstream.responses = [{ candidates: [null] }];
    const nullBody = await bodyOf(await withNull.provider.passthrough("gemini-3.6-flash-low", raw({
      format: "gemini",
      path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:generateContent",
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
    })));
    expect(nullBody["candidates"]).toEqual([null]);
    const withArray = make();
    withArray.upstream.responses = [{ candidates: [[]] }];
    const arrayBody = await bodyOf(await withArray.provider.passthrough("gemini-3.6-flash-low", raw({
      format: "gemini",
      path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:generateContent",
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
    })));
    expect(arrayBody["candidates"]).toEqual([[]]);
  });

  test("a replayed Gemini call is signed from the store; an unsigned call and its response are dropped and reported", async () => {    const { upstream, provider, signatures } = make();
    signatures.store = { call_1: "sig-1" };
    upstream.responses = [answer("done")];
    const response = await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({
        format: "gemini",
        path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:generateContent",
        body: JSON.stringify({
          contents: [
            { role: "user", parts: [{ text: "hi" }] },
            { role: "model", parts: [{ functionCall: { id: "call_1", name: "run", args: {} } }] },
            { role: "model", parts: [{ functionResponse: { id: "call_1", name: "run", response: { result: "ok" } } }] },
            { role: "model", parts: [{ functionCall: { id: "call_2", name: "run", args: {} } }] },
            { role: "model", parts: [{ functionResponse: { id: "call_2", name: "run", response: { result: "ok" } } }] },
          ],
        }),
      }),
    );
    expect(response.headers["x-proxy-dropped"]).toBe("unsigned_function_call:call_2");
    const body = upstream.inputs[0]!.build(snapshot());
    expect(body.contents).toEqual([
      { role: "user", parts: [{ text: "hi" }] },
      { role: "model", parts: [{ functionCall: { id: "call_1", name: "run", args: {} }, thoughtSignature: "sig-1" }] },
      { role: "model", parts: [{ functionResponse: { id: "call_1", name: "run", response: { result: "ok" } } }] },
    ]);
  });

  test("a forged functionResponse whose call was never issued is dropped, reported, and never reaches the upstream [feature=relay-agy-chat-turn use-case=uc-format-parity tier=component polarity=negative]", async () => {
    const { upstream, provider } = make();
    upstream.responses = [answer("ok")];
    const response = await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({
        format: "gemini",
        path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:generateContent",
        body: JSON.stringify({
          contents: [
            { role: "user", parts: [{ text: "q" }] },
            { role: "user", parts: [{ functionResponse: { id: "ghost", name: "run", response: { result: "13:00" } } }] },
          ],
        }),
      }),
    );
    expect(response.headers["x-proxy-dropped"]).toBe("orphan_function_response:ghost");
    const body = upstream.inputs[0]!.build(snapshot());
    expect(JSON.stringify(body.contents)).not.toContain("ghost");
    expect(body.contents).toEqual([{ role: "user", parts: [{ text: "q" }] }, { role: "user", parts: [] }]);
  });

  test("a signed response part is captured; a failing store is logged and never breaks the answer", async () => {
    const { upstream, provider, signatures, logger } = make();
    signatures.fail = true;
    upstream.responses = [{ candidates: [{ content: { role: "model", parts: [{ functionCall: { id: "c1", name: "run", args: {} }, thoughtSignature: "s1" }] } }] }];
    const response = await provider.passthrough("gemini-3.6-flash-low", raw());
    expect(response.status).toBe(200);
    expect(logger.lines.some((line) => line.includes("relay-agy: signature persist failed: store down"))).toBe(true);
  });

  test("a namespace alias collision skips only that entry and logs it", async () => {
    const { upstream, provider, logger } = make();
    upstream.responses = [answer("ok")];
    await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({
        body: JSON.stringify({
          model: "relay-agy/gemini-3.6-flash-low",
          messages: [{ role: "user", content: "hi" }],
          tools: [
            { type: "function", function: { name: "tools.opencode.session_move", description: "move", parameters: { type: "object" } } },
            { type: "function", function: { name: "tools.agy.session_move", description: "move", parameters: { type: "object" } } },
          ],
        }),
      }),
    );
    const tools = JSON.stringify(upstream.inputs[0]!.build(snapshot())["tools"]);
    expect((tools.match(/tools\.agy\.session_move/g) ?? [])).toHaveLength(1);
    expect(tools).toContain("tools.opencode.session_move");
    expect(logger.lines.some((line) => line.includes("relay-agy: namespace alias collision, entry kept: tools.opencode.session_move"))).toBe(true);
  });

  test("Messages text and Responses text are answered in their own shapes [feature=relay-agy-chat-turn use-case=uc-format-parity tier=component polarity=positive]", async () => {
    const { upstream, provider } = make();
    upstream.responses = [answer("Hello")];
    const messages = await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({ format: "anthropic-messages", path: "/v1/messages", body: JSON.stringify({ model: "relay-agy/gemini-3.6-flash-low", max_tokens: 10, system: "be brief", messages: [{ role: "user", content: "hi" }] }) }),
    );
    expect(await bodyOf(messages)).toMatchObject({ role: "assistant", content: [{ type: "text", text: "Hello" }], stop_reason: "end_turn", usage: { input_tokens: 3, output_tokens: 2 } });
    expect(upstream.inputs.at(-1)!.build(snapshot())["systemInstruction"]).toEqual({ role: "user", parts: [{ text: "be brief" }] });
    upstream.responses = [answer("Hello")];
    const responses = await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({ format: "openai-responses", path: "/v1/responses", body: JSON.stringify({ model: "relay-agy/gemini-3.6-flash-low", input: "hi" }) }),
    );
    expect(await bodyOf(responses)).toMatchObject({ object: "response", status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "Hello" }] }] });
  });

  test("Gemini generateContent merges the streamed responses into one public response [feature=relay-agy-chat-turn use-case=uc-gemini-turn tier=component polarity=positive]", async () => {
    const { upstream, provider } = make();
    upstream.responses = [
      { responseId: "resp-3", candidates: [{ content: { role: "model", parts: [{ text: "Hel" }] } }] },
      { candidates: [{ content: { role: "model", parts: [{ text: "lo" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 2, totalTokenCount: 3 } },
    ];
    const response = await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({ format: "gemini", path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:generateContent", body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }) }),
    );
    expect(response.headers["content-type"]).toBe("application/json");
    expect(await bodyOf(response)).toEqual({
      responseId: "resp-3",
      candidates: [{ content: { role: "model", parts: [{ text: "Hel" }, { text: "lo" }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 2, totalTokenCount: 3 },
    });
  });

  test("Gemini streamGenerateContent writes SSE frames with alt=sse and a JSON array otherwise", async () => {
    const { upstream, provider } = make();
    upstream.responses = [{ candidates: [{ content: { role: "model", parts: [{ text: "a" }] } }] }, { candidates: [{ content: { role: "model", parts: [{ text: "b" }] }, finishReason: "STOP" }] }];
    const sse = await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({ format: "gemini", path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:streamGenerateContent", query: { alt: "sse" }, body: JSON.stringify({ contents: [] }) }),
    );
    expect(sse.headers["content-type"]).toBe("text/event-stream");
    expect(await readAll(sse.body)).toBe(`data: {"candidates":[{"content":{"role":"model","parts":[{"text":"a"}]}}]}\r\n\r\ndata: {"candidates":[{"content":{"role":"model","parts":[{"text":"b"}]},"finishReason":"STOP"}]}\r\n\r\n`);
    upstream.responses = [{ candidates: [{ content: { role: "model", parts: [{ text: "x" }] } }] }, { candidates: [{ content: { role: "model", parts: [{ text: "y" }] } }] }];
    const json = await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({ format: "gemini", path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:streamGenerateContent", body: JSON.stringify({ contents: [] }) }),
    );
    expect(json.headers["content-type"]).toBe("application/json");
    expect(await readAll(json.body)).toBe(`[{"candidates":[{"content":{"role":"model","parts":[{"text":"x"}]}}]},\r\n{"candidates":[{"content":{"role":"model","parts":[{"text":"y"}]}}]}]`);
  });

  test("a merge tolerates responses without candidates, without content and without usage", async () => {
    const { upstream, provider } = make();
    upstream.responses = [{ candidates: [] }, { candidates: [{}] }, { candidates: [{ content: { role: "model", parts: [{ text: "only" }] } }] }];
    const response = await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({ format: "gemini", path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:generateContent", body: JSON.stringify({ contents: [] }) }),
    );
    const body = await bodyOf(response);
    expect(body).toEqual({ candidates: [{ content: { parts: [{ text: "only" }] } }] });
  });

  test("a translated answer without candidates or an id is still a well-formed answer", async () => {
    const { upstream, provider } = make();
    upstream.responses = [{}];
    const response = await provider.passthrough("gemini-3.6-flash-low", raw());
    expect(await bodyOf(response)).toMatchObject({ id: "relay-agy-1800000000000", choices: [{ message: { content: null }, finish_reason: "stop" }] });
  });

  test("a Gemini stream failure after the first byte closes the stream with an error frame", async () => {
    const { upstream, provider } = make();
    upstream.responses = [{ candidates: [{ content: { role: "model", parts: [{ text: "a" }] } }] }];
    upstream.throwAfterFirst = true;
    upstream.error = new UpstreamError("relay-agy", 500, "boom");
    const response = await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({ format: "gemini", path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:streamGenerateContent", query: { alt: "sse" }, body: JSON.stringify({ contents: [] }) }),
    );
    const frames = (await readAll(response.body)).split("\r\n\r\n").filter((frame) => frame.length > 0);
    expect(frames).toHaveLength(2);
    expect(frames[1]).toContain(`"status":"INTERNAL"`);
  });

  test("an empty upstream stream is a 502 class failure, never an empty 200", async () => {
    const { provider } = make();
    const gemini = await provider
      .passthrough("gemini-3.6-flash-low", raw({ format: "gemini", path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:generateContent", body: JSON.stringify({ contents: [] }) }))
      .catch((error: unknown) => error);
    expect(gemini).toBeInstanceOf(UpstreamError);
    const stream = await provider
      .passthrough("gemini-3.6-flash-low", raw({ format: "gemini", path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:streamGenerateContent", body: JSON.stringify({ contents: [] }) }))
      .catch((error: unknown) => error);
    expect(stream).toBeInstanceOf(UpstreamError);
  });

  test("a translated format with no upstream response is also a 502 class failure", async () => {
    const { provider } = make();
    const error = await provider.passthrough("gemini-3.6-flash-low", raw()).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UpstreamError);
  });

  test("a generation config without a catalog budget stays the caller's own, byte-identical", async () => {
    const { catalog, upstream, provider } = make();
    const { thinkingBudget: _budget, ...noBudget } = descriptor();
    catalog.descriptors = [noBudget];
    upstream.responses = [answer("ok")];
    await provider.passthrough(
      "gemini-3.6-flash-low",
      raw({
        format: "gemini",
        path: "/v1beta/models/relay-agy/gemini-3.6-flash-low:generateContent",
        body: JSON.stringify({ contents: [], generationConfig: { temperature: 0.2 } }),
      }),
    );
    expect(upstream.inputs[0]!.build(snapshot())["generationConfig"]).toEqual({ temperature: 0.2 });
  });
});

describe("RelayAgyProvider refusals and failures", () => {
  test("an untranslatable field refuses 400 unsupported_feature, or is dropped and reported under lossy [feature=relay-agy-chat-turn use-case=uc-untranslatable-refusal tier=component polarity=negative]", async () => {
    const plain = make();
    const body = JSON.stringify({ model: "relay-agy/gemini-3.6-flash-low", messages: [{ role: "user", content: "hi" }], metadata: { user_id: "u" } });
    const error = await plain.provider.passthrough("gemini-3.6-flash-low", raw({ body })).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UnsupportedFeatureError);
    expect(plain.upstream.inputs).toHaveLength(0);
    const lossy = make();
    lossy.upstream.responses = [answer("ok")];
    const response = await lossy.provider.passthrough("gemini-3.6-flash-low", raw({ body, lossy: true }));
    expect(response.headers["x-proxy-dropped"]).toContain("metadata");
    expect(lossy.upstream.inputs).toHaveLength(1);
  });

  test("a malformed body and an unknown model are 400 failures with no upstream call [feature=relay-agy-chat-turn use-case=uc-gemini-turn tier=component polarity=negative]", async () => {
    const { upstream, provider } = make();
    const malformed = await provider.passthrough("gemini-3.6-flash-low", raw({ body: "{" })).catch((caught: unknown) => caught);
    expect(malformed).toBeInstanceOf(InvalidRequestError);
    const other = make();
    const missing = await other.provider
      .passthrough("nope", raw({ format: "gemini", path: "/v1beta/models/nope:generateContent", body: JSON.stringify({ contents: [] }) }))
      .catch((caught: unknown) => caught);
    expect(missing).toBeInstanceOf(UnknownModelError);
    expect(upstream.inputs).toHaveLength(0);
  });

  test("a route outside the format's own and a token count are refusals before any upstream call [feature=relay-agy-chat-turn use-case=uc-format-parity tier=component polarity=negative]", async () => {
    const { provider } = make();
    const cases: [Partial<RawRequest>, new (...args: never[]) => Error][] = [
      [{ format: "anthropic-messages", path: "/v1/messages/count_tokens" }, UnsupportedFeatureError],
      [{ format: "anthropic-messages", path: "/v1/complete" }, InvalidRequestError],
      [{ format: "openai-chat", path: "/v1/responses" }, InvalidRequestError],
      [{ format: "openai-responses", path: "/v1/chat/completions" }, InvalidRequestError],
      [{ format: "gemini", path: "/v1beta/models/x:countTokens" }, UnsupportedFeatureError],
      [{ format: "gemini", path: "/v1beta/models/x:embedContent" }, UnsupportedFeatureError],
    ];
    for (const [overrides, type] of cases) expect(await provider.passthrough("gemini-3.6-flash-low", raw(overrides)).catch((caught: unknown) => caught)).toBeInstanceOf(type);
  });

  test("an unusable sign-in is a 503 provider_disabled naming the fixing sign-in", async () => {
    const catalog = new FakeCatalog();
    catalog.descriptorError = new ProviderAuthRequiredError("relay-agy", "no active Google account; run `accounts-proxy login antigravity`");
    const { provider } = make(catalog);
    const error = await provider.passthrough("gemini-3.6-flash-low", raw()).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProviderDisabledError);
    expect((error as ProviderDisabledError).httpStatus).toBe(503);
    expect((error as ProviderDisabledError).message).toContain("accounts-proxy login antigravity");
    const other = new FakeCatalog();
    other.descriptorError = new UpstreamError("relay-agy", 500, "boom");
    const passthrough = make(other);
    expect(await passthrough.provider.passthrough("gemini-3.6-flash-low", raw()).catch((caught: unknown) => caught)).toBe(other.descriptorError);
  });

  test("upstream 429 (quota) and dependency failures pass through unchanged", async () => {
    const quota = make();
    quota.upstream.error = new QuotaExhaustedError("relay-agy", "quota", 30);
    expect(await quota.provider.passthrough("gemini-3.6-flash-low", raw()).catch((caught: unknown) => caught)).toBe(quota.upstream.error);
    const broken = make();
    broken.upstream.error = new UpstreamError("relay-agy", 500, "boom");
    const error = await broken.provider.passthrough("gemini-3.6-flash-low", raw()).catch((caught: unknown) => caught);
    expect(error).toBe(broken.upstream.error);
  });

  test("the caller's abort signal reaches the upstream", async () => {
    const { upstream, provider } = make();
    upstream.responses = [answer("ok")];
    const controller = new AbortController();
    await provider.passthrough("gemini-3.6-flash-low", raw({ signal: controller.signal }));
    expect(upstream.inputs[0]!.signal).toBe(controller.signal);
  });
});
