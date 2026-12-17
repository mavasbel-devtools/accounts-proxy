// Unit tier: relay-translate.ts — the three-format translators, the Gemini passthrough, the strict refusal set and
// the answer reader. The parity case proves translated text/tools equal the Gemini carrier's for one conversation.
import { describe, expect, test } from "bun:test";
import { InvalidRequestError, UnsupportedFeatureError } from "@accounts-proxy/core/domain/errors.ts";
import {
  translateAnswer,
  translateTurn,
  type AnswerSource,
  type TurnDraft,
} from "@accounts-proxy/provider-relay-agy/domain/relay-translate.ts";
import type { RelayContent } from "@accounts-proxy/provider-relay-agy/domain/relay-envelope.ts";
import type { RelayTurn } from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";

const strict = { lossy: false } as const;
const lossy = { lossy: true } as const;

function featuresOf(action: () => unknown): readonly string[] {
  try {
    action();
  } catch (error) {
    if (error instanceof UnsupportedFeatureError) return error.features;
    throw error;
  }
  throw new Error("expected UnsupportedFeatureError");
}

function invalidOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof InvalidRequestError) return error.message;
    throw error;
  }
  throw new Error("expected InvalidRequestError");
}

// ------------------------------------------------------------------ parity conversation and answer

const answerResponse = {
  candidates: [
    {
      content: {
        role: "model",
        parts: [
          { text: "Calling" },
          { functionCall: { id: "call_9", name: "run", args: { cmd: "ls" } } },
        ],
      },
      finishReason: "STOP",
    },
  ],
  usageMetadata: { promptTokenCount: 11, candidatesTokenCount: 7, totalTokenCount: 18 },
  responseId: "resp_1",
};

const geminiContents: readonly RelayContent[] = [
  { role: "user", parts: [{ text: "List files" }] },
  { role: "model", parts: [{ text: "Calling" }, { functionCall: { id: "call_9", name: "run", args: { cmd: "ls" } } }] },
  { role: "model", parts: [{ functionResponse: { id: "call_9", name: "run", response: { result: "a b" } } }] },
];

const geminiTools = [{ functionDeclarations: [{ name: "run", description: "run", parameters: { type: "object" } }] }];
const geminiGeneration = { maxOutputTokens: 1024, temperature: 0.2, topP: 0.9 };

const messagesBody = {
  model: "gemini-4-hydrogen",
  system: "Be brief.",
  messages: [
    { role: "user", content: "List files" },
    {
      role: "assistant",
      content: [
        { type: "text", text: "Calling" },
        { type: "tool_use", id: "call_9", name: "run", input: { cmd: "ls" } },
      ],
    },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "call_9", content: "a b" }] },
  ],
  max_tokens: 1024,
  temperature: 0.2,
  top_p: 0.9,
  stream: true,
  tools: [{ name: "run", description: "run", input_schema: { type: "object" } }],
  tool_choice: { type: "auto" },
};

const chatBody = {
  model: "gemini-4-hydrogen",
  messages: [
    { role: "system", content: "Be brief." },
    { role: "user", content: "List files" },
    {
      role: "assistant",
      content: "Calling",
      tool_calls: [{ id: "call_9", type: "function", function: { name: "run", arguments: '{"cmd":"ls"}' } }],
    },
    { role: "tool", tool_call_id: "call_9", content: "a b" },
  ],
  max_tokens: 1024,
  temperature: 0.2,
  top_p: 0.9,
  stream: true,
  tools: [{ type: "function", function: { name: "run", description: "run", parameters: { type: "object" } } }],
  tool_choice: "auto",
};

const responsesBody = {
  model: "gemini-4-hydrogen",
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
  tools: geminiTools,
  toolConfig: { functionCallingConfig: { mode: "AUTO" } },
  generationConfig: geminiGeneration,
};

function expectParity(draft: TurnDraft): void {
  expect(draft.contents).toEqual(geminiContents);
  expect(draft.systemInstruction).toEqual({ role: "user", parts: [{ text: "Be brief." }] });
  expect(draft.tools).toEqual(geminiTools);
  expect(draft.toolConfig).toEqual({ functionCallingConfig: { mode: "AUTO" } });
  expect(draft.generationConfig).toEqual(geminiGeneration);
}

describe("parity: the same conversation in four formats", () => {
  test("Messages, Chat and Responses translate to the Gemini carrier's envelope", () => {
    expectParity(translateTurn("anthropic-messages", messagesBody, strict));
    expectParity(translateTurn("openai-chat", chatBody, strict));
    expectParity(translateTurn("openai-responses", responsesBody, strict));
    expectParity(translateTurn("gemini", geminiBody, strict));
  });

  test("all four formats report the same trajectory turns", () => {
    const expected: readonly RelayTurn[] = [
      { role: "user", text: "List files" },
      { role: "assistant", text: "Calling" },
      { role: "tool", text: "" },
    ];
    for (const format of ["anthropic-messages", "openai-chat", "openai-responses", "gemini"] as const) {
      const body = format === "anthropic-messages" ? messagesBody : format === "openai-chat" ? chatBody : format === "openai-responses" ? responsesBody : geminiBody;
      expect(translateTurn(format, body, strict).turns).toEqual(expected);
    }
  });

  test("all four formats carry the same answer text and tool call [feature=relay-agy-chat-turn use-case=uc-format-parity tier=unit polarity=positive]", () => {
    const source: AnswerSource = { model: "gemini-4-hydrogen", id: "resp_1", createdAt: 1700000000, response: answerResponse };
    const messages = translateAnswer("anthropic-messages", source) as { content: Record<string, unknown>[] };
    const chat = translateAnswer("openai-chat", source) as { choices: { message: Record<string, unknown> }[] };
    const responses = translateAnswer("openai-responses", source) as { output: Record<string, unknown>[] };
    expect(messages.content[0]).toEqual({ type: "text", text: "Calling" });
    expect(messages.content[1]).toEqual({ type: "tool_use", id: "call_9", name: "run", input: { cmd: "ls" } });
    expect(chat.choices[0]!.message["content"]).toBe("Calling");
    expect(responses.output[0]).toEqual({ type: "message", role: "assistant", content: [{ type: "output_text", text: "Calling" }] });
  });
});

describe("orphan functionResponse", () => {
  test("a result whose call never precedes it is dropped and reported [feature=relay-agy-chat-turn use-case=uc-format-parity tier=unit polarity=negative]", () => {
    const draft = translateTurn(
      "gemini",
      {
        contents: [
          { role: "user", parts: [{ text: "q" }] },
          { role: "model", parts: [{ functionResponse: { id: "ghost", name: "run", response: { result: "13:00" } } }] },
        ],
      },
      strict,
    );
    expect(draft.contents).toEqual([{ role: "user", parts: [{ text: "q" }] }, { role: "model", parts: [] }]);
    expect(draft.dropped).toEqual(["orphan_function_response:ghost"]);
  });

  test("a result is bound by name when the call stated no id, and by id when the names differ", () => {
    const byName = translateTurn(
      "gemini",
      {
        contents: [
          { role: "model", parts: [{ functionCall: { name: "run", args: {} } }] },
          { role: "model", parts: [{ functionResponse: { id: "late", name: "run", response: { result: "ok" } } }] },
        ],
      },
      strict,
    );
    expect(byName.contents[1]).toEqual({ role: "model", parts: [{ functionResponse: { id: "late", name: "run", response: { result: "ok" } } }] });
    expect(byName.dropped).toEqual([]);
    const renamed = translateTurn(
      "gemini",
      {
        contents: [
          { role: "model", parts: [{ functionCall: { id: "c1", name: "run", args: {} } }] },
          { role: "model", parts: [{ functionResponse: { id: "c1", name: "other", response: { result: "ok" } } }] },
        ],
      },
      strict,
    );
    expect(renamed.dropped).toEqual([]);
    expect(renamed.contents[1]).toEqual({ role: "model", parts: [{ functionResponse: { id: "c1", name: "other", response: { result: "ok" } } }] });
    const wrongId = translateTurn(
      "gemini",
      {
        contents: [
          { role: "model", parts: [{ functionCall: { id: "c1", name: "run", args: {} } }] },
          { role: "model", parts: [{ functionResponse: { id: "c2", name: "run", response: { result: "ok" } } }] },
        ],
      },
      strict,
    );
    expect(wrongId.dropped).toEqual(["orphan_function_response:c2"]);
  });

  test("a result before its call, and a result naming no call, are dropped [feature=relay-agy-chat-turn use-case=uc-format-parity tier=unit polarity=negative]", () => {
    const early = translateTurn(
      "gemini",
      {
        contents: [
          { role: "model", parts: [{ functionResponse: { id: "c1", name: "run", response: { result: "ok" } } }] },
          { role: "model", parts: [{ functionCall: { id: "c1", name: "run", args: {} } }] },
          { role: "user", parts: [{ functionResponse: { response: { result: "nameless" } } }] },
          { role: "user", parts: [{ functionResponse: { name: "only-name", response: { result: "x" } } }] },
        ],
      },
      strict,
    );
    expect(early.dropped).toEqual(["orphan_function_response:c1", "orphan_function_response:unknown", "orphan_function_response:only-name"]);
    expect(early.contents[0]).toEqual({ role: "model", parts: [] });
    expect(early.contents[2]).toEqual({ role: "user", parts: [] });
    expect(early.contents[3]).toEqual({ role: "user", parts: [] });
  });

  test("a call that states only an id still binds its result, and a result with no name or id is dropped as unknown", () => {
    const draft = translateTurn(
      "gemini",
      {
        contents: [
          { role: "model", parts: [{ functionCall: { id: "c3", args: {} } }] },
          { role: "model", parts: [{ functionResponse: { id: "c3", name: "run", response: { result: "ok" } } }] },
          { role: "user", parts: [{ functionResponse: { response: { result: "no-name" } } }] },
        ],
      },
      strict,
    );
    expect(draft.dropped).toEqual(["orphan_function_response:unknown"]);
    expect(draft.contents[1]).toEqual({ role: "model", parts: [{ functionResponse: { id: "c3", name: "run", response: { result: "ok" } } }] });
  });
});

// ------------------------------------------------------------------ request: Anthropic Messages

describe("anthropic-messages request", () => {
  test("system as text blocks, a base64 image and a text-block tool result [feature=relay-agy-chat-turn use-case=uc-untranslatable-refusal tier=unit polarity=positive]", () => {
    const draft = translateTurn(
      "anthropic-messages",
      {
        max_tokens: 10,
        system: [
          { type: "text", text: "a" },
          { type: "text", text: "b" },
        ],
        messages: [
          { role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } }, { type: "text", text: "look" }] },
          { role: "assistant", content: [{ type: "tool_use", id: "c1", name: "run", input: {} }] },
          { role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: [{ type: "text", text: "one" }, { type: "text", text: "two" }] }] },
        ],
      },
      strict,
    );
    expect(draft.systemInstruction).toEqual({ role: "user", parts: [{ text: "a" }, { text: "b" }] });
    expect(draft.contents[0]).toEqual({ role: "user", parts: [{ inlineData: { mimeType: "image/png", data: "AAAA" } }, { text: "look" }] });
    expect(draft.contents[2]).toEqual({ role: "model", parts: [{ functionResponse: { id: "c1", name: "run", response: { result: "one\ntwo" } } }] });
  });

  test("a text block followed by a tool_result in one user message keeps the functionResponse in its own model content [feature=relay-agy-chat-turn use-case=uc-format-parity tier=unit polarity=positive]", () => {
    const draft = translateTurn(
      "anthropic-messages",
      {
        messages: [
          { role: "user", content: "hi" },
          { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "f", input: {} }] },
          { role: "user", content: [{ type: "text", text: "here" }, { type: "tool_result", tool_use_id: "t1", content: "r" }] },
        ],
      },
      strict,
    );
    // Wire law 7: the functionResponse run rides in a model-role content, never inside the caller's user content.
    expect(draft.contents).toEqual([
      { role: "user", parts: [{ text: "hi" }] },
      { role: "model", parts: [{ functionCall: { id: "t1", name: "f", args: {} } }] },
      { role: "user", parts: [{ text: "here" }] },
      { role: "model", parts: [{ functionResponse: { id: "t1", name: "f", response: { result: "r" } } }] },
    ]);
  });

  test("tools without a tool_choice default to VALIDATED, tools alone carry no declarations", () => {
    const draft = translateTurn("anthropic-messages", { messages: [{ role: "user", content: "hi" }], tools: [{ name: "t" }] }, strict);
    expect(draft.toolConfig).toEqual({ functionCallingConfig: { mode: "VALIDATED" } });
    expect(draft.tools).toEqual([{ functionDeclarations: [{ name: "t" }] }]);
    expect(translateTurn("anthropic-messages", { messages: [{ role: "user", content: "hi" }] }, strict).toolConfig).toBeUndefined();
    expect(translateTurn("anthropic-messages", { messages: [{ role: "user", content: "hi" }], tools: [] }, strict).tools).toBeUndefined();
    expect(translateTurn("anthropic-messages", { messages: [{ role: "user", content: "hi" }] }, strict).systemInstruction).toBeUndefined();
  });

  test("tool_choice any maps to VALIDATED and none refuses [feature=relay-agy-chat-turn use-case=uc-format-parity tier=unit polarity=negative]", () => {
    const base = { messages: [{ role: "user", content: "hi" }], tools: [{ name: "t" }] };
    expect(translateTurn("anthropic-messages", { ...base, tool_choice: { type: "any" } }, strict).toolConfig).toEqual({ functionCallingConfig: { mode: "VALIDATED" } });
    expect(featuresOf(() => translateTurn("anthropic-messages", { ...base, tool_choice: { type: "none" } }, strict))).toEqual(["tool_choice (only auto, any/required travel)"]);
    const dropped = translateTurn("anthropic-messages", { ...base, tool_choice: { type: "none" } }, lossy);
    expect(dropped.toolConfig).toBeUndefined();
    expect(dropped.dropped).toEqual(["tool_choice (only auto, any/required travel)"]);
  });

  test("an unknown top-level field refuses strictly and is dropped lossily", () => {
    const body = { messages: [{ role: "user", content: "hi" }], thinking: { type: "enabled" } };
    expect(featuresOf(() => translateTurn("anthropic-messages", body, strict))).toEqual(["thinking"]);
    const dropped = translateTurn("anthropic-messages", body, lossy);
    expect(dropped.dropped).toEqual(["thinking"]);
    expect(dropped.contents).toEqual([{ role: "user", parts: [{ text: "hi" }] }]);
  });

  test("cache_control, unknown blocks and non-base64 images are refused or dropped", () => {
    const body = {
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "a", cache_control: { type: "ephemeral" } },
            { type: "document", source: {} },
            { type: "image", source: { type: "url", url: "https://example.test/x.png" } },
          ],
        },
      ],
    };
    expect(featuresOf(() => translateTurn("anthropic-messages", body, strict))).toEqual([
      "messages[0].content[0].cache_control",
      "messages[0].content[1].document",
      "messages[0].content[2].source (only base64 images travel)",
    ]);
    const dropped = translateTurn("anthropic-messages", body, lossy);
    expect(dropped.contents).toEqual([{ role: "user", parts: [{ text: "a" }] }]);
    expect(dropped.dropped.length).toBe(3);
  });

  test("a base64 image missing its data is refused [feature=relay-agy-chat-turn use-case=uc-untranslatable-refusal tier=unit polarity=negative]", () => {
    const body = { messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png" } }] }] };
    expect(featuresOf(() => translateTurn("anthropic-messages", body, strict))).toEqual(["messages[0].content[0].source (only base64 images travel)"]);
  });

  test("an assistant turn after a tool result stays its own content", () => {
    const draft = translateTurn(
      "anthropic-messages",
      {
        messages: [
          { role: "user", content: "go" },
          { role: "assistant", content: [{ type: "tool_use", id: "c1", name: "run", input: {} }] },
          { role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: "ok" }] },
          { role: "assistant", content: "done" },
        ],
      },
      strict,
    );
    expect(draft.contents).toEqual([
      { role: "user", parts: [{ text: "go" }] },
      { role: "model", parts: [{ functionCall: { id: "c1", name: "run", args: {} } }] },
      { role: "model", parts: [{ functionResponse: { id: "c1", name: "run", response: { result: "ok" } } }] },
      { role: "model", parts: [{ text: "done" }] },
    ]);
    expect(draft.turns).toEqual([
      { role: "user", text: "go" },
      { role: "assistant", text: "" },
      { role: "tool", text: "" },
      { role: "assistant", text: "done" },
    ]);
  });

  test("a tool_result answering no tool_use is invalid", () => {
    const message = invalidOf(() =>
      translateTurn("anthropic-messages", { messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "x", content: "r" }] }] }, strict),
    );
    expect(message).toContain("answers no tool_use");
  });

  test("malformed messages bodies are invalid", () => {
    expect(invalidOf(() => translateTurn("anthropic-messages", null, strict))).toBe("request body must be a JSON object");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: "x" }, strict))).toBe("messages must be an array");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: ["x"] }, strict))).toContain("must be an object");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [{ role: "system", content: "x" }] }, strict))).toContain('must be "user" or "assistant"');
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [{ role: "user", content: 1 }] }, strict))).toContain("must be a string or an array");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [{ role: "user", content: [{ type: 1 }] }] }, strict))).toContain(".type must be a string");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [{ role: "user", content: [{ type: "text", text: 1 }] }] }, strict))).toContain(".text must be a string");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [{ role: "user", content: [{ type: "image" }] }] }, strict))).toContain(".source must be an object");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [{ role: "assistant", content: [{ type: "tool_use", id: 1 }] }] }, strict))).toContain(".id must be a string");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [{ role: "assistant", content: [{ type: "tool_use", id: "i", name: 1 }] }] }, strict))).toContain(".name must be a string");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [{ role: "assistant", content: [{ type: "tool_use", id: "i", name: "n", input: 1 }] }] }, strict))).toContain(".input must be an object");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: 1 }] }] }, strict))).toContain(".tool_use_id must be a string");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "i" }] }] }, strict))).toContain("answers no tool_use");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], system: 1 }, strict))).toBe("system must be a string or an array of text blocks");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], system: [1] }, strict))).toContain("system[0] must be an object");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], system: [{ type: "image" }] }, strict))).toContain('system[0].type must be "text"');
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], system: [{ type: "text" }] }, strict))).toContain("system[0].text must be a string");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], tools: "x" }, strict))).toBe("tools must be an array");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], tools: [{ name: 1 }] }, strict))).toContain("tools[0].name must be a string");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], tools: [{ name: "t", description: 1 }] }, strict))).toContain("description must be a string");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], tools: [{ name: "t", input_schema: 1 }] }, strict))).toContain("input_schema must be an object");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], max_tokens: "x" }, strict))).toContain("max_tokens must be a number");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], temperature: "x" }, strict))).toContain("temperature must be a number");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], top_p: "x" }, strict))).toContain("top_p must be a number");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], top_k: "x" }, strict))).toContain("top_k must be a number");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], stop_sequences: "x" }, strict))).toContain("stop_sequences must be an array");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], stop_sequences: [1] }, strict))).toContain("stop_sequences[0] must be a string");
    expect(invalidOf(() => translateTurn("anthropic-messages", { messages: [], tool_choice: "auto" }, strict))).toContain("tool_choice must be an object");
  });

  test("a tool_result with a non-text, non-string content is invalid", () => {
    const message = invalidOf(() =>
      translateTurn(
        "anthropic-messages",
        {
          messages: [
            { role: "assistant", content: [{ type: "tool_use", id: "c1", name: "run", input: {} }] },
            { role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: 1 }] },
          ],
        },
        strict,
      ),
    );
    expect(message).toContain("must be a string or an array of text blocks");
  });
});

// ------------------------------------------------------------------ request: OpenAI Chat

describe("openai-chat request", () => {
  test("content arrays carry text and base64 images; stop takes a string or an array", () => {
    const draft = translateTurn(
      "openai-chat",
      {
        messages: [
          { role: "user", content: [{ type: "text", text: "look" }, { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }] },
          { role: "assistant", content: null },
        ],
        stop: "END",
      },
      strict,
    );
    expect(draft.contents[0]).toEqual({ role: "user", parts: [{ text: "look" }, { inlineData: { mimeType: "image/png", data: "AAAA" } }] });
    expect(draft.contents[1]).toEqual({ role: "model", parts: [] });
    expect(draft.generationConfig).toEqual({ stopSequences: ["END"] });
    const arrayStop = translateTurn("openai-chat", { messages: [], stop: ["a", "b"] }, strict);
    expect(arrayStop.generationConfig).toEqual({ stopSequences: ["a", "b"] });
  });

  test("max_completion_tokens wins over max_tokens", () => {
    const draft = translateTurn("openai-chat", { messages: [], max_tokens: 1, max_completion_tokens: 2 }, strict);
    expect(draft.generationConfig).toEqual({ maxOutputTokens: 2 });
  });

  test("tool_choice required maps to VALIDATED; none refuses; tools without a choice default to VALIDATED", () => {
    const tools = [{ type: "function", function: { name: "t" } }];
    expect(translateTurn("openai-chat", { messages: [], tools, tool_choice: "required" }, strict).toolConfig).toEqual({ functionCallingConfig: { mode: "VALIDATED" } });
    expect(translateTurn("openai-chat", { messages: [], tools }, strict).toolConfig).toEqual({ functionCallingConfig: { mode: "VALIDATED" } });
    expect(featuresOf(() => translateTurn("openai-chat", { messages: [], tools, tool_choice: "none" }, strict))).toEqual(["tool_choice (only auto, any/required travel)"]);
  });

  test("non-function tools, remote images, unknown fields and unknown parts are refused (dropped lossily)", () => {
    const body = {
      messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "https://example.test/x.png" } }, { type: "audio", data: "x" }] }],
      tools: [{ type: "web_search" }],
      metadata: { a: 1 },
    };
    expect(featuresOf(() => translateTurn("openai-chat", body, strict))).toEqual([
      "metadata",
      "messages[0].content[0].image_url (only a base64 data URL travels)",
      "messages[0].content[1].audio",
      "tools[0].type",
    ]);
    const dropped = translateTurn("openai-chat", body, lossy);
    expect(dropped.contents).toEqual([{ role: "user", parts: [] }]);
    expect(dropped.tools).toBeUndefined();
    expect(dropped.dropped).toEqual([
      "metadata",
      "messages[0].content[0].image_url (only a base64 data URL travels)",
      "messages[0].content[1].audio",
      "tools[0].type",
    ]);
  });

  test("unknown tool fields are refused", () => {
    const body = { messages: [], tools: [{ type: "function", function: { name: "t", strict: true } }] };
    expect(featuresOf(() => translateTurn("openai-chat", body, strict))).toEqual(["tools[0].function.strict"]);
  });

  test("a tool message answering no call is invalid", () => {
    const message = invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "tool", tool_call_id: "x", content: "r" }] }, strict));
    expect(message).toContain("answers no tool call");
  });

  test("malformed Chat bodies are invalid", () => {
    expect(invalidOf(() => translateTurn("openai-chat", null, strict))).toBe("request body must be a JSON object");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: "x" }, strict))).toBe("messages must be an array");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "nope" }] }, strict))).toContain("is not a Chat role");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "user", content: 1 }] }, strict))).toContain("must be a string, null or an array");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "user", content: [1] }] }, strict))).toContain("must be an object");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "user", content: [{ type: "text", text: 1 }] }] }, strict))).toContain(".text must be a string");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "user", content: [{ type: "image_url", image_url: 1 }] }] }, strict))).toContain(".image_url must be an object");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: 1 } }] }] }, strict))).toContain(".url must be a string");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "assistant", tool_calls: "x" }] }, strict))).toContain("tool_calls must be an array");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "assistant", tool_calls: [{}] }] }, strict))).toContain("function must be an object");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "assistant", tool_calls: [{ id: 1, function: {} }] }] }, strict))).toContain(".id must be a string");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "assistant", tool_calls: [{ id: "i", function: {} }] }] }, strict))).toContain(".name must be a string");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "assistant", tool_calls: [{ id: "i", function: { name: "n" } }] }] }, strict))).toContain(".arguments must be a string");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "assistant", tool_calls: [{ id: "i", function: { name: "n", arguments: "{" } }] }] }, strict))).toContain("tool arguments are not JSON");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "assistant", tool_calls: [{ id: "i", function: { name: "n", arguments: "1" } }] }] }, strict))).toContain("tool arguments must be an object");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [{ role: "tool", tool_call_id: "x", content: 1 }] }, strict))).toContain("tool_call_id answers no tool call");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [], tools: "x" }, strict))).toBe("tools must be an array");
    expect(featuresOf(() => translateTurn("openai-chat", { messages: [], tools: [{}] }, strict))).toEqual(["tools[0].type"]);
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [], tools: [{ type: "function" }] }, strict))).toContain("tools[0].function must be an object");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [], tools: [{ type: "function", function: { name: 1 } }] }, strict))).toContain("name must be a string");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [], tools: [{ type: "function", function: { name: "t", description: 1 } }] }, strict))).toContain("description must be a string");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [], tools: [{ type: "function", function: { name: "t", parameters: 1 } }] }, strict))).toContain("parameters must be an object");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [], max_tokens: "x" }, strict))).toContain("max_tokens must be a number");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [], max_completion_tokens: "x" }, strict))).toContain("max_completion_tokens must be a number");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [], temperature: "x" }, strict))).toContain("temperature must be a number");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [], top_p: "x" }, strict))).toContain("top_p must be a number");
    expect(invalidOf(() => translateTurn("openai-chat", { messages: [], stop: 1 }, strict))).toContain("stop must be an array");
  });

  test("a tool message with a matching call id and no arguments object is carried", () => {
    const draft = translateTurn(
      "openai-chat",
      {
        messages: [
          { role: "assistant", tool_calls: [{ id: "c", type: "function", function: { name: "run", arguments: "{}" } }] },
          { role: "tool", tool_call_id: "c", content: "ok" },
        ],
      },
      strict,
    );
    expect(draft.contents[1]).toEqual({ role: "model", parts: [{ functionResponse: { id: "c", name: "run", response: { result: "ok" } } }] });
  });
});

// ------------------------------------------------------------------ request: OpenAI Responses

describe("openai-responses request", () => {
  test("a string input and developer instructions", () => {
    const draft = translateTurn("openai-responses", { input: "hi", instructions: "rules" }, strict);
    expect(draft.contents).toEqual([{ role: "user", parts: [{ text: "hi" }] }]);
    expect(draft.systemInstruction).toEqual({ role: "user", parts: [{ text: "rules" }] });
  });

  test("message parts carry input/output text and base64 images; system and developer messages join the system", () => {
    const draft = translateTurn(
      "openai-responses",
      {
        input: [
          { role: "system", content: "sys" },
          { role: "developer", content: "dev" },
          { role: "user", content: [{ type: "input_text", text: "look" }, { type: "input_image", image_url: "data:image/png;base64,AAAA" }, { type: "input_text", text: "x" }] },
        ],
      },
      strict,
    );
    expect(draft.systemInstruction).toEqual({ role: "user", parts: [{ text: "sys" }, { text: "dev" }] });
    expect(draft.contents).toEqual([{ role: "user", parts: [{ text: "look" }, { inlineData: { mimeType: "image/png", data: "AAAA" } }, { text: "x" }] }]);
  });

  test("store false passes, store true refuses", () => {
    expect(translateTurn("openai-responses", { input: "hi", store: false }, strict).contents).toHaveLength(1);
    expect(featuresOf(() => translateTurn("openai-responses", { input: "hi", store: true }, strict))).toEqual(["store"]);
    expect(translateTurn("openai-responses", { input: "hi", store: true }, lossy).dropped).toEqual(["store"]);
  });

  test("tool_choice required maps to VALIDATED; none and a named tool refuse", () => {
    const tools = [{ type: "function", name: "t" }];
    expect(translateTurn("openai-responses", { input: "hi", tools, tool_choice: "required" }, strict).toolConfig).toEqual({ functionCallingConfig: { mode: "VALIDATED" } });
    expect(featuresOf(() => translateTurn("openai-responses", { input: "hi", tools, tool_choice: "none" }, strict))).toHaveLength(1);
    expect(featuresOf(() => translateTurn("openai-responses", { input: "hi", tools, tool_choice: { type: "function", name: "t" } }, strict))).toHaveLength(1);
  });

  test("tools without a tool_choice default to VALIDATED", () => {
    expect(translateTurn("openai-responses", { input: "hi", tools: [{ type: "function", name: "t" }] }, strict).toolConfig).toEqual({ functionCallingConfig: { mode: "VALIDATED" } });
    expect(translateTurn("openai-responses", { input: "hi" }, strict).toolConfig).toBeUndefined();
  });

  test("non-function tools and unknown part types are refused or dropped", () => {
    const body = { input: [{ role: "user", content: [{ type: "input_file", file_id: "f" }] }], tools: [{ type: "web_search" }] };
    expect(featuresOf(() => translateTurn("openai-responses", body, strict))).toEqual(["input[0].content[0].input_file", "tools[0].type"]);
    const dropped = translateTurn("openai-responses", body, lossy);
    expect(dropped.contents).toEqual([{ role: "user", parts: [] }]);
    expect(dropped.tools).toBeUndefined();
  });

  test("a remote input_image is refused (dropped lossily)", () => {
    const body = { input: [{ role: "user", content: [{ type: "input_image", image_url: "https://example.test/x.png" }] }] };
    expect(featuresOf(() => translateTurn("openai-responses", body, strict))).toEqual(["input[0].content[0].image_url (only a base64 data URL travels)"]);
    expect(translateTurn("openai-responses", body, lossy).contents).toEqual([{ role: "user", parts: [] }]);
  });

  test("unknown tool fields are refused", () => {
    expect(featuresOf(() => translateTurn("openai-responses", { input: "hi", tools: [{ type: "function", name: "t", strict: true }] }, strict))).toEqual(["tools[0].strict"]);
  });

  test("a function_call_output answering no call is invalid", () => {
    const message = invalidOf(() => translateTurn("openai-responses", { input: [{ type: "function_call_output", call_id: "x", output: "r" }] }, strict));
    expect(message).toContain("answers no function_call");
  });

  test("malformed Responses bodies are invalid", () => {
    expect(invalidOf(() => translateTurn("openai-responses", null, strict))).toBe("request body must be a JSON object");
    expect(invalidOf(() => translateTurn("openai-responses", { input: 1 }, strict))).toBe("input must be a string or an array of items");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [1] }, strict))).toContain("input[0] must be an object");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ type: "function_call" }] }, strict))).toContain(".call_id must be a string");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ type: "function_call", call_id: "c" }] }, strict))).toContain(".name must be a string");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ type: "function_call", call_id: "c", name: "n" }] }, strict))).toContain(".arguments must be a string");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ type: "function_call", call_id: "c", name: "n", arguments: "{" }] }, strict))).toContain("not JSON");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ type: "function_call_output", call_id: 1 }] }, strict))).toContain(".call_id must be a string");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ type: "function_call_output", call_id: "x" }] }, strict))).toContain("answers no function_call");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ type: "reasoning" }] }, strict))).toContain("is not a Responses input item");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ role: "nope" }] }, strict))).toContain("is not a Responses role");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ role: "user", content: 1 }] }, strict))).toContain("must be a string or an array");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ role: "user", content: [1] }] }, strict))).toContain("must be an object");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ role: "user", content: [{ type: "output_text", text: 1 }] }] }, strict))).toContain(".text must be a string");
    expect(invalidOf(() => translateTurn("openai-responses", { input: [{ role: "user", content: [{ type: "input_image", image_url: 1 }] }] }, strict))).toContain(".image_url must be a string");
    expect(invalidOf(() => translateTurn("openai-responses", { input: "hi", instructions: 1 }, strict))).toContain("instructions must be a string");
    expect(invalidOf(() => translateTurn("openai-responses", { input: "hi", tools: "x" }, strict))).toBe("tools must be an array");
    expect(invalidOf(() => translateTurn("openai-responses", { input: "hi", tools: [{ type: "function" }] }, strict))).toContain("tools[0].name must be a string");
    expect(invalidOf(() => translateTurn("openai-responses", { input: "hi", tools: [{ type: "function", name: "t", description: 1 }] }, strict))).toContain("description must be a string");
    expect(invalidOf(() => translateTurn("openai-responses", { input: "hi", tools: [{ type: "function", name: "t", parameters: 1 }] }, strict))).toContain("parameters must be an object");
    expect(invalidOf(() => translateTurn("openai-responses", { input: "hi", max_output_tokens: "x" }, strict))).toContain("max_output_tokens must be a number");
    expect(invalidOf(() => translateTurn("openai-responses", { input: "hi", temperature: "x" }, strict))).toContain("temperature must be a number");
    expect(invalidOf(() => translateTurn("openai-responses", { input: "hi", top_p: "x" }, strict))).toContain("top_p must be a number");
  });

  test("a function_call_output follows its call and carries the call's name", () => {
    const draft = translateTurn(
      "openai-responses",
      {
        input: [
          { type: "function_call", call_id: "c", name: "run", arguments: "{}" },
          { type: "function_call_output", call_id: "c", output: "ok" },
        ],
      },
      strict,
    );
    expect(draft.contents[1]).toEqual({ role: "model", parts: [{ functionResponse: { id: "c", name: "run", response: { result: "ok" } } }] });
  });
});

// ------------------------------------------------------------------ request: Gemini passthrough

describe("gemini request", () => {
  test("the caller's own fields pass through unchanged, default role is user", () => {
    const body = { contents: [{ parts: [{ text: "hi" }] }], tools: [], toolConfig: { functionCallingConfig: {} }, systemInstruction: { role: "user", parts: [] }, generationConfig: { temperature: 1 } };
    const draft = translateTurn("gemini", body, strict);
    expect(draft.contents).toEqual([{ role: "user", parts: [{ text: "hi" }] }]);
    expect(draft.tools).toEqual([]);
    expect(draft.toolConfig).toEqual({ functionCallingConfig: {} });
    expect(draft.systemInstruction).toEqual({ role: "user", parts: [] });
    expect(draft.generationConfig).toEqual({ temperature: 1 });
    expect(translateTurn("gemini", { contents: [] }, strict).generationConfig).toEqual({});
    expect(translateTurn("gemini", { contents: [] }, strict).systemInstruction).toBeUndefined();
  });

  test("thought parts are left out of the trajectory text, an explicit false keeps it", () => {
    const draft = translateTurn(
      "gemini",
      { contents: [{ role: "model", parts: [{ text: "plan", thought: true }, { text: "kept", thought: false }, { text: "answer" }] }] },
      strict,
    );
    expect(draft.turns).toEqual([{ role: "assistant", text: "keptanswer" }]);
  });

  test("an unknown top-level key refuses or is dropped", () => {
    expect(featuresOf(() => translateTurn("gemini", { contents: [], safetySettings: [] }, strict))).toEqual(["safetySettings"]);
    expect(translateTurn("gemini", { contents: [], safetySettings: [] }, lossy).dropped).toEqual(["safetySettings"]);
  });

  test("malformed Gemini bodies are invalid", () => {
    expect(invalidOf(() => translateTurn("gemini", null, strict))).toBe("request body must be a JSON object");
    expect(invalidOf(() => translateTurn("gemini", { contents: "x" }, strict))).toBe("contents must be an array");
    expect(invalidOf(() => translateTurn("gemini", { contents: [1] }, strict))).toContain("contents[0] must be an object");
    expect(invalidOf(() => translateTurn("gemini", { contents: [{ role: "nope", parts: [] }] }, strict))).toContain('must be "user" or "model"');
    expect(invalidOf(() => translateTurn("gemini", { contents: [{ parts: "x" }] }, strict))).toContain("parts must be an array");
    expect(invalidOf(() => translateTurn("gemini", { contents: [{ parts: [1] }] }, strict))).toContain("parts[0] must be an object");
    expect(invalidOf(() => translateTurn("gemini", { contents: [], systemInstruction: 1 }, strict))).toContain("systemInstruction must be an object");
    expect(invalidOf(() => translateTurn("gemini", { contents: [], tools: 1 }, strict))).toBe("tools must be an array");
    expect(invalidOf(() => translateTurn("gemini", { contents: [], toolConfig: 1 }, strict))).toContain("toolConfig must be an object");
    expect(invalidOf(() => translateTurn("gemini", { contents: [], generationConfig: 1 }, strict))).toContain("generationConfig must be an object");
  });
});

// ------------------------------------------------------------------ answer direction

describe("answer direction", () => {
  const base: AnswerSource = { model: "m", id: "id", createdAt: 5, response: {} };

  test("thought parts are excluded and text parts are joined", () => {
    const response = { candidates: [{ content: { parts: [{ text: "a" }, { text: "ignore", thought: true }, { text: "b" }] } }] };
    const messages = translateAnswer("anthropic-messages", { ...base, response }) as { content: Record<string, unknown>[] };
    expect(messages.content).toEqual([{ type: "text", text: "ab" }]);
  });

  test("tool calls without an id get ap_call_<n> and without args get an empty object", () => {
    const response = {
      candidates: [
        {
          content: {
            parts: [
              { functionCall: { name: "a" } },
              { functionCall: { id: "x", name: "b", args: { k: 1 } } },
              { functionCall: { name: "c", args: {} } },
            ],
          },
        },
      ],
    };
    const messages = translateAnswer("anthropic-messages", { ...base, response }) as { content: Record<string, unknown>[] };
    expect(messages.content).toEqual([
      { type: "tool_use", id: "ap_call_1", name: "a", input: {} },
      { type: "tool_use", id: "x", name: "b", input: { k: 1 } },
      { type: "tool_use", id: "ap_call_3", name: "c", input: {} },
    ]);
  });

  test("MAX_TOKENS maps to each format's truncation reason, STOP to the normal one", () => {
    const keep = { candidates: [{ content: { parts: [{ text: "x" }] }, finishReason: "MAX_TOKENS" }] };
    const messages = translateAnswer("anthropic-messages", { ...base, response: keep }) as Record<string, unknown>;
    const chat = translateAnswer("openai-chat", { ...base, response: keep }) as { choices: { finish_reason: string }[] };
    const responses = translateAnswer("openai-responses", { ...base, response: keep }) as Record<string, unknown>;
    expect(messages["stop_reason"]).toBe("max_tokens");
    expect(chat.choices[0]!.finish_reason).toBe("length");
    expect(responses["status"]).toBe("incomplete");
    const stop = { candidates: [{ content: { parts: [{ text: "x" }] }, finishReason: "STOP" }] };
    expect((translateAnswer("anthropic-messages", { ...base, response: stop }) as Record<string, unknown>)["stop_reason"]).toBe("end_turn");
    expect((translateAnswer("openai-chat", { ...base, response: stop }) as { choices: { finish_reason: string }[] }).choices[0]!.finish_reason).toBe("stop");
    expect((translateAnswer("openai-responses", { ...base, response: stop }) as Record<string, unknown>)["status"]).toBe("completed");
  });

  test("an empty answer yields an empty content list, a null Chat content and an empty Responses output", () => {
    const source = { ...base, response: {} };
    expect((translateAnswer("anthropic-messages", source) as Record<string, unknown>)["content"]).toEqual([]);
    const chat = translateAnswer("openai-chat", source) as { choices: { message: Record<string, unknown>; finish_reason: string }[] };
    expect(chat.choices[0]!.message).toEqual({ role: "assistant", content: null });
    expect(chat.choices[0]!.finish_reason).toBe("stop");
    expect((translateAnswer("openai-responses", source) as Record<string, unknown>)["output"]).toEqual([]);
  });

  test("a candidate without parts, or a non-object first candidate, is an empty answer", () => {
    expect((translateAnswer("openai-chat", { ...base, response: { candidates: [{}] } }) as { choices: { message: Record<string, unknown> }[] }).choices[0]!.message["content"]).toBeNull();
    expect((translateAnswer("openai-chat", { ...base, response: { candidates: [1] } }) as { choices: { message: Record<string, unknown> }[] }).choices[0]!.message["content"]).toBeNull();
    expect((translateAnswer("openai-chat", { ...base, response: { candidates: { parts: [] } } }) as { choices: { message: Record<string, unknown> }[] }).choices[0]!.message["content"]).toBeNull();
  });

  test("usage maps field by field, is zero when absent and totals from the parts when the total is absent", () => {
    const withUsage = { usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4 } };
    expect((translateAnswer("anthropic-messages", { ...base, response: withUsage }) as Record<string, unknown>)["usage"]).toEqual({ input_tokens: 3, output_tokens: 4 });
    expect((translateAnswer("openai-chat", { ...base, response: withUsage }) as Record<string, unknown>)["usage"]).toEqual({ prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 });
    expect((translateAnswer("openai-responses", { ...base, response: withUsage }) as Record<string, unknown>)["usage"]).toEqual({ input_tokens: 3, output_tokens: 4, total_tokens: 7 });
    const withTotal = { usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4, totalTokenCount: 99 } };
    expect((translateAnswer("openai-responses", { ...base, response: withTotal }) as Record<string, unknown>)["usage"]).toEqual({ input_tokens: 3, output_tokens: 4, total_tokens: 99 });
    const noUsage = { usageMetadata: { promptTokenCount: "x" } };
    expect((translateAnswer("anthropic-messages", { ...base, response: noUsage }) as Record<string, unknown>)["usage"]).toEqual({ input_tokens: 0, output_tokens: 0 });
    expect((translateAnswer("anthropic-messages", { ...base, response: "x" as unknown as Record<string, unknown> }) as Record<string, unknown>)["usage"]).toEqual({ input_tokens: 0, output_tokens: 0 });
  });

  test("a functionCall with a non-string name is invalid", () => {
    const response = { candidates: [{ content: { parts: [{ functionCall: { name: 1 } }] } }] };
    expect(invalidOf(() => translateAnswer("anthropic-messages", { ...base, response }))).toBe("answer functionCall.name must be a string");
  });

  test("the Chat tool_calls carry a JSON arguments string, and the Responses items carry both ids", () => {
    const chat = translateAnswer("openai-chat", { ...base, response: answerResponse }) as { choices: { message: Record<string, unknown>; finish_reason: string }[] };
    expect(chat.choices[0]!.message["tool_calls"]).toEqual([{ id: "call_9", type: "function", function: { name: "run", arguments: '{"cmd":"ls"}' } }]);
    expect(chat.choices[0]!.finish_reason).toBe("tool_calls");
    const responses = translateAnswer("openai-responses", { ...base, response: answerResponse }) as { output: Record<string, unknown>[] };
    expect(responses.output[1]).toEqual({ type: "function_call", id: "call_9", call_id: "call_9", name: "run", arguments: '{"cmd":"ls"}' });
  });

  test("a caller-supplied answer id and clock value are used verbatim", () => {
    const messages = translateAnswer("anthropic-messages", { model: "mm", id: "ii", createdAt: 7, response: {} });
    const chat = translateAnswer("openai-chat", { model: "mm", id: "ii", createdAt: 7, response: {} });
    const responses = translateAnswer("openai-responses", { model: "mm", id: "ii", createdAt: 7, response: {} });
    expect(messages["model"]).toBe("mm");
    expect(messages["id"]).toBe("ii");
    expect(chat["created"]).toBe(7);
    expect(responses["created_at"]).toBe(7);
  });
});
