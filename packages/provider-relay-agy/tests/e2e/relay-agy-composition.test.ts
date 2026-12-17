// E2E: the relay-agy composition suite (plan step 10a, Amendment A13). Every case drives a real daemon through the
// shared harness (apps/proxy/src/main/cli.ts serve under the coverage preload, hermetic home, replay upstreams) and
// asserts observable HTTP answers and daemon log lines, never internal calls. The tables below walk the translators'
// refusal and acceptance shapes in one daemon so startup is amortized; the focused describes cover signatures,
// trajectories, aliasing, the envelope, upstream retries, the model catalog and the provider's route/stream rules.
import { afterAll, afterEach, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { removeTemporary } from "@accounts-proxy/test-support/temporary.ts";
import {
  accountsFile,
  loggedEventually,
  makeHome,
  proxyLogWith,
  readPool,
  runProxy,
  startDaemon,
  startSignedInDaemon,
  writePool,
  type Daemon,
  type Home,
  type SignedInDaemon,
} from "@accounts-proxy/test-support/e2e/proxy-process.ts";
import { brokenStream, envelopeStream, jsonResponse, ReplayUpstreams } from "@accounts-proxy/test-support/e2e/upstreams.ts";

setDefaultTimeout(120_000);

const GENERATE = "/v1internal:streamGenerateContent";
const MODELS = "/v1internal:fetchAvailableModels";
const upstreams = new ReplayUpstreams().start();

const RELAY_YAML = [
  "providers:",
  "  claude: {enabled: true, acknowledgeTermsRisk: true}",
  "  antigravity: {enabled: true, acknowledgeTermsRisk: true}",
  "  relay-agy: {enabled: true, acknowledgeTermsRisk: true}",
  "",
].join("\n");

const GEMINI_MODEL = "gemini-3.6-flash-low";
const CLAUDE_MODEL = "claude-sonnet-5-5-low";
const OTHER_MODEL = "gpt-oss-120b-medium";

let main: SignedInDaemon;

beforeAll(async () => {
  main = await startSignedInDaemon(upstreams.seamEnv(), RELAY_YAML);
});

afterAll(async () => {
  await main?.daemon.stop();
  upstreams.stop();
});

afterEach(() => upstreams.reset());

// ---------------------------------------------------------------- helpers

type Sent = { readonly model: string; readonly request: Record<string, unknown>; readonly raw: Record<string, unknown> };

function sent(): Sent {
  const raw = JSON.parse(upstreams.find(GENERATE).at(-1)!.body) as Record<string, unknown>;
  return { model: raw["model"] as string, request: raw["request"] as Record<string, unknown>, raw };
}

const called = () => upstreams.find(GENERATE).length;

function geminiAnswer(parts: Record<string, unknown>[], extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }], ...extra };
}

const ok = () => envelopeStream(geminiAnswer([{ text: "ok" }]));
const answers = (count: number) => Array.from({ length: count }, () => ok);

async function gemini(model: string, body: unknown, options: { token?: string; lossy?: boolean; stream?: boolean; query?: string } = {}) {
  const res = await fetch(
    `${main.daemon.url}/gemini/v1beta/models/${encodeURIComponent(`relay-agy/${model}`)}:${options.stream === true ? "streamGenerateContent" : "generateContent"}${options.query ?? ""}`,
    {
      method: "POST",
      headers: {
        ...(options.token === undefined ? { "x-goog-api-key": main.token } : options.token === "" ? {} : { "x-goog-api-key": options.token }),
        "content-type": "application/json",
        ...(options.lossy === true ? { "x-proxy-lossy": "1" } : {}),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
  );
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, body: parse(text) };
}

async function dialect(route: "anthropic" | "openai", path: string, body: unknown, token = main.token) {
  const res = await fetch(`${main.daemon.url}/${route}${path}`, {
    method: "POST",
    headers: { "x-api-key": token, "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, body: parse(text) };
}

function parse(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const errorMessage = (answer: { body: Record<string, unknown> }): string => {
  const error = answer.body["error"] as { message?: string } | string | undefined;
  return typeof error === "object" && error !== null ? (error["message"] ?? "") : typeof error === "string" ? error : "";
};

const MESSAGES = "/v1/messages";
const CHAT = "/v1/chat/completions";
const RESPONSES = "/v1/responses";

type Call = { readonly name: string; readonly format: "anthropic" | "openai" | "gemini"; readonly path: string; readonly body: unknown };

const messages = (body: Record<string, unknown>): Call => ({ name: "messages", format: "anthropic", path: MESSAGES, body: { model: `relay-agy/${GEMINI_MODEL}`, max_tokens: 32, ...body } });
const chat = (body: Record<string, unknown>): Call => ({ name: "chat", format: "openai", path: CHAT, body: { model: `relay-agy/${GEMINI_MODEL}`, ...body } });
const responses = (body: Record<string, unknown>): Call => ({ name: "responses", format: "openai", path: RESPONSES, body: { model: `relay-agy/${GEMINI_MODEL}`, ...body } });
const geminiBody = (body: unknown): Call => ({ name: "gemini", format: "gemini", path: "", body });

async function call(entry: Call) {
  return entry.format === "gemini" ? gemini(GEMINI_MODEL, entry.body) : dialect(entry.format, entry.path, entry.body);
}

// ---------------------------------------------------------------- translator refusals

describe("translator refusals: every untranslatable shape answers 400 before any upstream call", () => {
  const image = (source: Record<string, unknown>) => messages({ messages: [{ role: "user", content: [{ type: "image", source }] }] });
  const cases: [string, Call, string][] = [
    ["messages unknown top-level key", messages({ messages: [{ role: "user", content: "hi" }], metadata: { user_id: "u" } }), "metadata"],
    ["messages non-base64 image", image({ type: "url", url: "https://x/y.png" }), "only base64 images travel"],
    ["messages image source not an object", messages({ messages: [{ role: "user", content: [{ type: "image", source: 5 }] }] }), "source must be an object"],
    ["messages tool_choice none", messages({ messages: [{ role: "user", content: "hi" }], tools: [{ name: "t", input_schema: {} }], tool_choice: { type: "none" } }), "only auto, any/required travel"],
    ["messages forced named tool", messages({ messages: [{ role: "user", content: "hi" }], tools: [{ name: "t", input_schema: {} }], tool_choice: { type: "tool", name: "t" } }), "only auto, any/required travel"],
    ["messages tool_choice not an object", messages({ messages: [{ role: "user", content: "hi" }], tool_choice: "auto" }), "tool_choice must be an object"],
    ["messages cache_control", messages({ messages: [{ role: "user", content: [{ type: "text", text: "hi", cache_control: { type: "ephemeral" } }] }] }), "cache_control"],
    ["messages unknown block type", messages({ messages: [{ role: "user", content: [{ type: "document" }] }] }), ".document"],
    ["messages content not an array or string", messages({ messages: [{ role: "user", content: 5 }] }), "content must be a string or an array"],
    ["messages not an array", messages({ messages: {} }), "messages must be an array"],
    ["messages entry not an object", messages({ messages: [5] }), "messages[0] must be an object"],
    ["messages role invalid", messages({ messages: [{ role: "system", content: "hi" }] }), `must be "user" or "assistant"`],
    ["messages block not an object", messages({ messages: [{ role: "user", content: [5] }] }), "content[0] must be an object"],
    ["messages block type not a string", messages({ messages: [{ role: "user", content: [{ type: 5 }] }] }), "type must be a string"],
    ["messages text not a string", messages({ messages: [{ role: "user", content: [{ type: "text", text: 5 }] }] }), "text must be a string"],
    ["messages tool_use id not a string", messages({ messages: [{ role: "assistant", content: [{ type: "tool_use", id: 5, name: "t", input: {} }] }] }), "id must be a string"],
    ["messages tool_use name not a string", messages({ messages: [{ role: "assistant", content: [{ type: "tool_use", id: "a", name: 5, input: {} }] }] }), "name must be a string"],
    ["messages tool_use input not an object", messages({ messages: [{ role: "assistant", content: [{ type: "tool_use", id: "a", name: "t", input: 5 }] }] }), "input must be an object"],
    ["messages tool_result unknown call", messages({ messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "ghost", content: "x" }] }] }), "answers no tool_use"],
    ["messages tool_result content not a string or array", messages({ messages: [{ role: "user", content: "hi" }, { role: "assistant", content: [{ type: "tool_use", id: "a", name: "t", input: {} }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: 5 }] }] }), "content must be a string or an array of text blocks"],
    ["messages tool_result block not an object", messages({ messages: [{ role: "user", content: "hi" }, { role: "assistant", content: [{ type: "tool_use", id: "a", name: "t", input: {} }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: [5] }] }] }), "content[0] must be an object"],
    ["messages tool_result block text not a string", messages({ messages: [{ role: "user", content: "hi" }, { role: "assistant", content: [{ type: "tool_use", id: "a", name: "t", input: {} }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: [{ type: "text", text: 5 }] }] }] }), "text must be a string"],
    ["messages tools not an array", messages({ messages: [{ role: "user", content: "hi" }], tools: {} }), "tools must be an array"],
    ["messages tool not an object", messages({ messages: [{ role: "user", content: "hi" }], tools: [5] }), "tools[0] must be an object"],
    ["messages tool name not a string", messages({ messages: [{ role: "user", content: "hi" }], tools: [{ name: 5 }] }), "name must be a string"],
    ["messages tool description not a string", messages({ messages: [{ role: "user", content: "hi" }], tools: [{ name: "t", description: 5 }] }), "description must be a string"],
    ["messages tool input_schema not an object", messages({ messages: [{ role: "user", content: "hi" }], tools: [{ name: "t", input_schema: 5 }] }), "input_schema must be an object"],
    ["messages tool unknown key", messages({ messages: [{ role: "user", content: "hi" }], tools: [{ name: "t", cache_control: {} }] }), "tools[0].cache_control"],
    ["messages system not a string or array", messages({ messages: [{ role: "user", content: "hi" }], system: 5 }), "system must be a string or an array"],
    ["messages system block not an object", messages({ messages: [{ role: "user", content: "hi" }], system: [5] }), "system[0] must be an object"],
    ["messages system block not text", messages({ messages: [{ role: "user", content: "hi" }], system: [{ type: "image" }] }), `system[0].type must be "text"`],
    ["messages system text not a string", messages({ messages: [{ role: "user", content: "hi" }], system: [{ type: "text", text: 5 }] }), "system[0].text must be a string"],
    ["messages max_tokens not a number", messages({ messages: [{ role: "user", content: "hi" }], max_tokens: "x" }), "max_tokens must be a number"],
    ["messages temperature not a number", messages({ messages: [{ role: "user", content: "hi" }], temperature: "x" }), "temperature must be a number"],
    ["messages top_p not a number", messages({ messages: [{ role: "user", content: "hi" }], top_p: "x" }), "top_p must be a number"],
    ["messages top_k not a number", messages({ messages: [{ role: "user", content: "hi" }], top_k: "x" }), "top_k must be a number"],
    ["messages stop_sequences not an array", messages({ messages: [{ role: "user", content: "hi" }], stop_sequences: "x" }), "stop_sequences must be an array"],
    ["messages stop_sequences entry not a string", messages({ messages: [{ role: "user", content: "hi" }], stop_sequences: [5] }), "stop_sequences[0] must be a string"],
    ["chat unknown top-level key", chat({ messages: [{ role: "user", content: "hi" }], logprobs: true }), "logprobs"],
    ["chat not an array", chat({ messages: {} }), "messages must be an array"],
    ["chat entry not an object", chat({ messages: [5] }), "messages[0] must be an object"],
    ["chat role invalid", chat({ messages: [{ role: "developer", content: "hi" }] }), "is not a Chat role"],
    ["chat content not string, null or array", chat({ messages: [{ role: "user", content: 5 }] }), "content must be a string, null or an array"],
    ["chat part not an object", chat({ messages: [{ role: "user", content: [5] }] }), "content[0] must be an object"],
    ["chat text not a string", chat({ messages: [{ role: "user", content: [{ type: "text", text: 5 }] }] }), "text must be a string"],
    ["chat image_url not an object", chat({ messages: [{ role: "user", content: [{ type: "image_url", image_url: 5 }] }] }), "image_url must be an object"],
    ["chat image_url.url not a string", chat({ messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: 5 } }] }] }), "image_url.url must be a string"],
    ["chat image not a data URL", chat({ messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "https://x/y.png" } }] }] }), "only a base64 data URL travels"],
    ["chat unknown part type", chat({ messages: [{ role: "user", content: [{ type: "audio" }] }] }), ".audio"],
    ["chat tool_calls not an array", chat({ messages: [{ role: "assistant", tool_calls: {} }] }), "tool_calls must be an array"],
    ["chat tool call not an object", chat({ messages: [{ role: "assistant", tool_calls: [5] }] }), "tool_calls[0] must be an object"],
    ["chat tool function not an object", chat({ messages: [{ role: "assistant", tool_calls: [{ id: "a", function: 5 }] }] }), "function must be an object"],
    ["chat tool call id not a string", chat({ messages: [{ role: "assistant", tool_calls: [{ id: 5, function: { name: "t", arguments: "{}" } }] }] }), "id must be a string"],
    ["chat tool name not a string", chat({ messages: [{ role: "assistant", tool_calls: [{ id: "a", function: { name: 5, arguments: "{}" } }] }] }), "function.name must be a string"],
    ["chat tool arguments not a string", chat({ messages: [{ role: "assistant", tool_calls: [{ id: "a", function: { name: "t", arguments: 5 } }] }] }), "function.arguments must be a string"],
    ["chat tool arguments not JSON", chat({ messages: [{ role: "assistant", tool_calls: [{ id: "a", function: { name: "t", arguments: "{oops" } }] }] }), "tool arguments are not JSON"],
    ["chat tool arguments not an object", chat({ messages: [{ role: "assistant", tool_calls: [{ id: "a", function: { name: "t", arguments: "[]" } }] }] }), "tool arguments must be an object"],
    ["chat tool result unknown call", chat({ messages: [{ role: "tool", tool_call_id: "ghost", content: "x" }] }), "answers no tool call"],
    ["chat tool result content not a string", chat({ messages: [{ role: "assistant", tool_calls: [{ id: "a", function: { name: "t", arguments: "{}" } }] }, { role: "tool", tool_call_id: "a", content: 5 }] }), "content must be a string"],
    ["chat tools not an array", chat({ messages: [{ role: "user", content: "hi" }], tools: {} }), "tools must be an array"],
    ["chat tool not an object", chat({ messages: [{ role: "user", content: "hi" }], tools: [5] }), "tools[0] must be an object"],
    ["chat tool type not a function", chat({ messages: [{ role: "user", content: "hi" }], tools: [{ type: "web_search" }] }), "tools[0].type"],
    ["chat tool function name not a string", chat({ messages: [{ role: "user", content: "hi" }], tools: [{ type: "function", function: { name: 5 } }] }), "function.name must be a string"],
    ["chat tool parameters not an object", chat({ messages: [{ role: "user", content: "hi" }], tools: [{ type: "function", function: { name: "t", parameters: 5 } }] }), "parameters must be an object"],
    ["chat tool function unknown key", chat({ messages: [{ role: "user", content: "hi" }], tools: [{ type: "function", function: { name: "t", strict: true } }] }), "function.strict"],
    ["chat max_tokens not a number", chat({ messages: [{ role: "user", content: "hi" }], max_tokens: "x" }), "max_tokens must be a number"],
    ["chat max_completion_tokens not a number", chat({ messages: [{ role: "user", content: "hi" }], max_completion_tokens: "x" }), "max_completion_tokens must be a number"],
    ["chat temperature not a number", chat({ messages: [{ role: "user", content: "hi" }], temperature: "x" }), "temperature must be a number"],
    ["chat top_p not a number", chat({ messages: [{ role: "user", content: "hi" }], top_p: "x" }), "top_p must be a number"],
    ["chat stop not a string or array", chat({ messages: [{ role: "user", content: "hi" }], stop: 5 }), "stop must be an array"],
    ["chat stop entry not a string", chat({ messages: [{ role: "user", content: "hi" }], stop: [5] }), "stop[0] must be a string"],
    ["chat tool_choice invalid", chat({ messages: [{ role: "user", content: "hi" }], tools: [{ type: "function", function: { name: "t" } }], tool_choice: "none" }), "only auto, any/required travel"],
    ["responses store true", responses({ input: "hi", store: true }), "store"],
    ["responses input not a string or array", responses({ input: 5 }), "input must be a string or an array of items"],
    ["responses item not an object", responses({ input: [5] }), "input[0] must be an object"],
    ["responses item type invalid", responses({ input: [{ type: "reasoning" }] }), "is not a Responses input item"],
    ["responses role invalid", responses({ input: [{ type: "message", role: "tool", content: "hi" }] }), "is not a Responses role"],
    ["responses content not a string or array", responses({ input: [{ role: "user", content: 5 }] }), "content must be a string or an array"],
    ["responses part not an object", responses({ input: [{ role: "user", content: [5] }] }), "content[0] must be an object"],
    ["responses text not a string", responses({ input: [{ role: "user", content: [{ type: "input_text", text: 5 }] }] }), "text must be a string"],
    ["responses image_url not a string", responses({ input: [{ role: "user", content: [{ type: "input_image", image_url: 5 }] }] }), "image_url must be a string"],
    ["responses image not a data URL", responses({ input: [{ role: "user", content: [{ type: "input_image", image_url: "https://x/y.png" }] }] }), "only a base64 data URL travels"],
    ["responses unknown part type", responses({ input: [{ role: "user", content: [{ type: "input_audio" }] }] }), ".input_audio"],
    ["responses function_call missing call_id", responses({ input: [{ type: "function_call", call_id: 5, name: "t", arguments: "{}" }] }), "call_id must be a string"],
    ["responses function_call name not a string", responses({ input: [{ type: "function_call", call_id: "a", name: 5, arguments: "{}" }] }), "name must be a string"],
    ["responses function_call arguments not a string", responses({ input: [{ type: "function_call", call_id: "a", name: "t", arguments: 5 }] }), "arguments must be a string"],
    ["responses function_call arguments not JSON", responses({ input: [{ type: "function_call", call_id: "a", name: "t", arguments: "{oops" }] }), "tool arguments are not JSON"],
    ["responses function_call arguments not an object", responses({ input: [{ type: "function_call", call_id: "a", name: "t", arguments: "[]" }] }), "tool arguments must be an object"],
    ["responses function_call_output unknown call", responses({ input: [{ type: "function_call_output", call_id: "ghost", output: "x" }] }), "answers no function_call"],
    ["responses function_call_output not a string", responses({ input: [{ type: "function_call", call_id: "a", name: "t", arguments: "{}" }, { type: "function_call_output", call_id: "a", output: 5 }] }), "output must be a string"],
    ["responses tools not an array", responses({ input: "hi", tools: {} }), "tools must be an array"],
    ["responses tool not an object", responses({ input: "hi", tools: [5] }), "tools[0] must be an object"],
    ["responses tool type not a function", responses({ input: "hi", tools: [{ type: "web_search" }] }), "tools[0].type"],
    ["responses tool name not a string", responses({ input: "hi", tools: [{ type: "function", name: 5 }] }), "name must be a string"],
    ["responses tool description not a string", responses({ input: "hi", tools: [{ type: "function", name: "t", description: 5 }] }), "description must be a string"],
    ["responses tool parameters not an object", responses({ input: "hi", tools: [{ type: "function", name: "t", parameters: 5 }] }), "parameters must be an object"],
    ["responses tool unknown key", responses({ input: "hi", tools: [{ type: "function", name: "t", strict: true }] }), "tools[0].strict"],
    ["responses max_output_tokens not a number", responses({ input: "hi", max_output_tokens: "x" }), "max_output_tokens must be a number"],
    ["responses temperature not a number", responses({ input: "hi", temperature: "x" }), "temperature must be a number"],
    ["responses top_p not a number", responses({ input: "hi", top_p: "x" }), "top_p must be a number"],
    ["responses tool_choice invalid", responses({ input: "hi", tools: [{ type: "function", name: "t" }], tool_choice: "none" }), "only auto, any/required travel"],
    ["gemini contents not an array", geminiBody({ contents: {} }), "contents must be an array"],
    ["gemini content not an object", geminiBody({ contents: [5] }), "contents[0] must be an object"],
    ["gemini role invalid", geminiBody({ contents: [{ role: "system", parts: [] }] }), `must be "user" or "model"`],
    ["gemini parts not an array", geminiBody({ contents: [{ role: "user", parts: {} }] }), "parts must be an array"],
    ["gemini part not an object", geminiBody({ contents: [{ role: "user", parts: [5] }] }), "parts[0] must be an object"],
    ["gemini systemInstruction not an object", geminiBody({ contents: [], systemInstruction: 5 }), "systemInstruction must be an object"],
    ["gemini tools not an array", geminiBody({ contents: [], tools: {} }), "tools must be an array"],
    ["gemini toolConfig not an object", geminiBody({ contents: [], toolConfig: 5 }), "toolConfig must be an object"],
    ["gemini generationConfig not an object", geminiBody({ contents: [], generationConfig: 5 }), "generationConfig must be an object"],
    ["gemini unknown top-level key", geminiBody({ contents: [], safetySettings: [] }), "safetySettings"],
    ["messages tool_choice type not a string", messages({ messages: [{ role: "user", content: "hi" }], tools: [{ name: "t" }], tool_choice: { type: 5 } }), "only auto, any/required travel"],
    ["non-object body", geminiBody([1, 2] as unknown as Record<string, unknown>), "request body must be a JSON object"],
    ["invalid JSON body", { name: "gemini", format: "gemini", path: "", body: "{oops" }, "not valid JSON"],
  ];

  test("every refused shape is a 400 naming it and makes no upstream call", async () => {
    let checked = 0;
    for (const [name, entry, expected] of cases) {
      const before = called();
      const answer = await call(entry);
      expect({ name, status: answer.status }).toEqual({ name, status: 400 });
      expect({ name, message: errorMessage(answer) }).toMatchObject({ name, message: expect.stringContaining(expected) });
      expect({ name, calls: called() }).toEqual({ name, calls: before });
      checked += 1;
    }
    expect(checked).toBe(cases.length);
  });

  test("lossy drops every refused shape and reports the exact dropped set", async () => {
    upstreams.script(GENERATE, ...answers(3));
    const imageUrl = await fetch(`${main.daemon.url}/openai${CHAT}`, {
      method: "POST",
      headers: { "x-api-key": main.token, "content-type": "application/json", "x-proxy-lossy": "1" },
      body: JSON.stringify({ model: `relay-agy/${GEMINI_MODEL}`, messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "https://x/y.png" } }] }], logprobs: true }),
    });
    expect(imageUrl.status).toBe(200);
    expect(imageUrl.headers.get("x-proxy-dropped")?.split(",").sort()).toEqual(["logprobs", "messages[0].content[0].image_url (only a base64 data URL travels)"]);
    const choices = await fetch(`${main.daemon.url}/anthropic${MESSAGES}`, {
      method: "POST",
      headers: { "x-api-key": main.token, "content-type": "application/json", "x-proxy-lossy": "1" },
      body: JSON.stringify({ model: `relay-agy/${GEMINI_MODEL}`, max_tokens: 8, messages: [{ role: "user", content: [{ type: "document", data: "x" }] }], tool_choice: { type: "none" } }),
    });
    expect(choices.status).toBe(200);
    expect(choices.headers.get("x-proxy-dropped")).toBe("messages[0].content[0].document,tool_choice (only auto, any/required travel)");
  });
});

// ---------------------------------------------------------------- translator acceptance

describe("translator acceptance: every accepted shape reaches the ported envelope", () => {
  const cases: [string, Call][] = [
    ["messages text", messages({ messages: [{ role: "user", content: "hi" }] })],
    ["messages system string", messages({ messages: [{ role: "user", content: "hi" }], system: "be brief" })],
    ["messages system blocks", messages({ messages: [{ role: "user", content: "hi" }], system: [{ type: "text", text: "a" }, { type: "text", text: "b" }] })],
    ["messages base64 image", messages({ messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } }] }] })],
    ["messages tool loop with string result", messages({ messages: [{ role: "user", content: "hi" }, { role: "assistant", content: [{ type: "tool_use", id: "a", name: "t", input: { z: 1 } }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: "done" }] }] })],
    ["messages tool result blocks", messages({ messages: [{ role: "user", content: "hi" }, { role: "assistant", content: [{ type: "tool_use", id: "a", name: "t", input: {} }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] }] }] })],
    ["messages empty content", messages({ messages: [{ role: "user", content: [] }] })],
    ["messages without max_tokens", { name: "messages-no-max", format: "anthropic", path: MESSAGES, body: { model: `relay-agy/${GEMINI_MODEL}`, messages: [{ role: "user", content: "hi" }] } }],
    ["messages consecutive same role", messages({ messages: [{ role: "user", content: "a" }, { role: "user", content: "b" }] })],
    ["messages tool_choice auto", messages({ messages: [{ role: "user", content: "hi" }], tools: [{ name: "t" }], tool_choice: { type: "auto" } })],
    ["messages tool_choice any", messages({ messages: [{ role: "user", content: "hi" }], tools: [{ name: "t" }], tool_choice: { type: "any" } })],
    ["messages sampling fields", messages({ messages: [{ role: "user", content: "hi" }], temperature: 0.2, top_p: 0.9, top_k: 5, stop_sequences: ["x"] })],
    ["messages thought part", messages({ messages: [{ role: "assistant", content: [{ type: "text", text: "thinking", thought: true }, { type: "text", text: "answer" }] }] })],
    ["chat text", chat({ messages: [{ role: "user", content: "hi" }] })],
    ["chat system message", chat({ messages: [{ role: "system", content: "be brief" }, { role: "user", content: "hi" }] })],
    ["chat data URL image", chat({ messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }] }] })],
    ["chat null content", chat({ messages: [{ role: "user", content: "hi" }, { role: "assistant", content: null }] })],
    ["chat text parts", chat({ messages: [{ role: "user", content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] }] })],
    ["chat tool loop", chat({ messages: [{ role: "user", content: "hi" }, { role: "assistant", content: null, tool_calls: [{ id: "a", function: { name: "t", arguments: "{\"z\":1}" } }] }, { role: "tool", tool_call_id: "a", content: "done" }], tools: [{ type: "function", function: { name: "t", description: "d", parameters: { type: "object" } } }] })],
    ["chat tool_choice required", chat({ messages: [{ role: "user", content: "hi" }], tools: [{ type: "function", function: { name: "t" } }], tool_choice: "required" })],
    ["chat stop string and sampling", chat({ messages: [{ role: "user", content: "hi" }], stop: "x", temperature: 0.1, top_p: 0.8 })],
    ["chat max_completion_tokens", chat({ messages: [{ role: "user", content: "hi" }], max_completion_tokens: 10 })],
    ["responses input string", responses({ input: "hi" })],
    ["responses instructions", responses({ input: "hi", instructions: "be brief" })],
    ["responses role messages", responses({ input: [{ role: "developer", content: "d" }, { role: "system", content: "s" }, { role: "user", content: [{ type: "input_text", text: "u" }] }, { role: "assistant", content: [{ type: "output_text", text: "a" }] }] })],
    ["responses image", responses({ input: [{ role: "user", content: [{ type: "input_image", image_url: "data:image/png;base64,AAAA" }] }] })],
    ["responses tool loop", responses({ input: [{ role: "user", content: "hi" }, { type: "function_call", call_id: "a", name: "t", arguments: "{}" }, { type: "function_call_output", call_id: "a", output: "done" }], tools: [{ type: "function", name: "t", description: "d", parameters: { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object" } }] })],
    ["responses store false", responses({ input: "hi", store: false })],
    ["responses tool_choice required", responses({ input: "hi", tools: [{ type: "function", name: "t" }], tool_choice: "required" })],
    ["responses sampling", responses({ input: "hi", max_output_tokens: 10, temperature: 0.1, top_p: 0.8 })],
    ["gemini default role", geminiBody({ contents: [{ parts: [{ text: "hi" }] }] })],
    ["gemini full request", geminiBody({ contents: [{ role: "user", parts: [{ text: "hi" }] }], systemInstruction: { role: "user", parts: [{ text: "s" }] }, tools: [{ functionDeclarations: [{ name: "t", parametersJsonSchema: { $schema: "x", type: "object" } }] }], toolConfig: { functionCallingConfig: { mode: "AUTO" } }, generationConfig: { temperature: 0.2 } })],
    ["gemini thought part", geminiBody({ contents: [{ role: "model", parts: [{ text: "thinking", thought: true }, { text: "answer" }] }] })],
  ];

  test("every accepted shape answers 200 and sends the translated request upstream", async () => {
    upstreams.script(GENERATE, ...answers(cases.length));
    const before = called();
    for (const [name, entry] of cases) {
      const answer = await call(entry);
      expect({ name, status: answer.status, text: answer.text }).toMatchObject({ name, status: 200 });
    }
    expect(called()).toBe(before + cases.length);
  });

  test("the accepted shapes carry their fields into the ported envelope", async () => {
    upstreams.script(GENERATE, ...answers(6));
    await dialect("anthropic", MESSAGES, {
      model: `relay-agy/${GEMINI_MODEL}`,
      max_tokens: 32,
      system: "be brief",
      temperature: 0.2,
      top_p: 0.9,
      top_k: 5,
      stop_sequences: ["x"],
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } }] }],
      tools: [{ name: "t", description: "d", input_schema: { type: "object" } }],
      tool_choice: { type: "auto" },
    });
    const m = sent().request;
    expect(m["systemInstruction"]).toEqual({ role: "user", parts: [{ text: "be brief" }] });
    expect(m["contents"]).toEqual([{ role: "user", parts: [{ inlineData: { mimeType: "image/png", data: "AAAA" } }] }]);
    expect(m["tools"]).toEqual([{ functionDeclarations: [{ name: "t", description: "d", parameters: { type: "object" } }] }]);
    expect(m["toolConfig"]).toEqual({ functionCallingConfig: { mode: "AUTO" } });
    expect(m["generationConfig"]).toMatchObject({ maxOutputTokens: 32, temperature: 0.2, topP: 0.9, topK: 5, stopSequences: ["x"] });

    await dialect("openai", CHAT, { model: `relay-agy/${GEMINI_MODEL}`, messages: [{ role: "user", content: "hi" }], tools: [{ type: "function", function: { name: "t" } }] });
    expect(sent().request["toolConfig"]).toEqual({ functionCallingConfig: { mode: "VALIDATED" } });

    await dialect("openai", RESPONSES, { model: `relay-agy/${GEMINI_MODEL}`, input: "hi", store: false });
    expect(sent().request["generationConfig"]).toEqual({ thinkingConfig: { includeThoughts: true, thinkingBudget: 1000 } });

    await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }], tools: [{ functionDeclarations: [{ name: "t", parametersJsonSchema: { type: "object" } }] }] });
    expect(sent().request["tools"]).toEqual([{ functionDeclarations: [{ name: "t", parametersJsonSchema: { type: "object" } }] }]);

    await dialect("anthropic", MESSAGES, { model: `relay-agy/${GEMINI_MODEL}`, max_tokens: 8, messages: [{ role: "user", content: "hi" }] });
    expect(sent().request["generationConfig"]).toMatchObject({ maxOutputTokens: 8 });
  });
});

// ---------------------------------------------------------------- answer direction

describe("answer direction: the measured Gemini answer becomes the caller's own shape", () => {
  const frames = () => [
    { responseId: "resp-7" },
    { candidates: [{ content: { parts: [{ text: "a" }, { text: "hidden", thought: true }, 5, { functionCall: { name: "f", args: null } }, { functionCall: { id: "c2", name: "g", args: { x: 1 } } }] }, finishReason: "MAX_TOKENS" }], usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4 } },
    { candidates: "bad", usageMetadata: "bad" },
    { usageMetadata: { promptTokenCount: "x", candidatesTokenCount: "y" } },
    { usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4, totalTokenCount: 9 } },
  ];

  test("a merged answer reports truncated text and calls in every caller format", async () => {
    upstreams.script(GENERATE, () => envelopeStream(...frames()), () => envelopeStream(...frames()), () => envelopeStream(...frames()), () => envelopeStream(...frames()));
    const native = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(native.status).toBe(200);
    const parts = (native.body["candidates"] as { content: { parts: Record<string, unknown>[] }; finishReason: string }[])[0]!;
    expect(parts.finishReason).toBe("MAX_TOKENS");
    expect(parts.content.parts).toHaveLength(5);
    expect((native.body["usageMetadata"] as { totalTokenCount: number }).totalTokenCount).toBe(9);

    const messages = await dialect("anthropic", MESSAGES, { model: `relay-agy/${GEMINI_MODEL}`, max_tokens: 8, messages: [{ role: "user", content: "hi" }] });
    // The answer id is the upstream responseId the first frame states.
    expect(messages.body["id"]).toBe("resp-7");
    expect(messages.body["stop_reason"]).toBe("tool_use");
    expect(messages.body["content"]).toEqual([
      { type: "text", text: "a" },
      { type: "tool_use", id: "ap_call_1", name: "f", input: {} },
      { type: "tool_use", id: "c2", name: "g", input: { x: 1 } },
    ]);

    const chat = await dialect("openai", CHAT, { model: `relay-agy/${GEMINI_MODEL}`, messages: [{ role: "user", content: "hi" }] });
    // The usage totals come from the last stated usageMetadata, whose totalTokenCount is explicit.
    expect(chat.body["usage"]).toEqual({ prompt_tokens: 3, completion_tokens: 4, total_tokens: 9 });
    expect(chat.body["choices"]).toEqual([{ index: 0, message: { role: "assistant", content: "a", tool_calls: [{ id: "ap_call_1", type: "function", function: { name: "f", arguments: "{}" } }, { id: "c2", type: "function", function: { name: "g", arguments: "{\"x\":1}" } }] }, finish_reason: "tool_calls" }]);

    const responses = await dialect("openai", RESPONSES, { model: `relay-agy/${GEMINI_MODEL}`, input: "hi" });
    expect((responses.body["output"] as { type: string }[]).map((o) => o.type)).toEqual(["message", "function_call", "function_call"]);
    expect(responses.body["status"]).toBe("incomplete");
  });

  test("an answer with no candidate, no parts and no usage is an empty answer, never an error", async () => {
    upstreams.script(GENERATE, () => envelopeStream({}), () => envelopeStream({}), () => envelopeStream({}), () => envelopeStream({ candidates: [{ content: { parts: "x" } }] }));
    const native = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(native.status).toBe(200);
    expect(native.body["candidates"]).toBeUndefined();
    const messages = await dialect("anthropic", MESSAGES, { model: `relay-agy/${GEMINI_MODEL}`, max_tokens: 8, messages: [{ role: "user", content: "hi" }] });
    expect(messages.body["content"]).toEqual([]);
    expect(messages.body["usage"]).toEqual({ input_tokens: 0, output_tokens: 0 });
    const chat = await dialect("openai", CHAT, { model: `relay-agy/${GEMINI_MODEL}`, messages: [{ role: "user", content: "hi" }] });
    expect((chat.body["choices"] as { message: { content: unknown } }[])[0]!.message.content).toBeNull();
    const responses = await dialect("openai", RESPONSES, { model: `relay-agy/${GEMINI_MODEL}`, input: "hi" });
    expect(responses.body["output"]).toEqual([]);
  });
});

  test("degraded answer shapes are read without fabricating fields", async () => {
    const frames = (body: Record<string, unknown>) => () => envelopeStream(body);
    const variants: [string, Record<string, unknown>][] = [
      ["candidates not an array", { candidates: 5 }],
      ["first candidate not an object", { candidates: [5] }],
      ["parts not an array", { candidates: [{ content: { parts: "x" } }] }],
      ["content not an object", { candidates: [{ finishReason: "STOP" }] }],
      ["usage fields not numbers", { candidates: [{ content: { parts: [{ text: "u" }] } }], usageMetadata: { promptTokenCount: "x", candidatesTokenCount: "y", totalTokenCount: "z" } }],
    ];
    for (const [name, body] of variants) {
      upstreams.reset();
      upstreams.script(GENERATE, ...[1, 2, 3, 4].map(() => frames(body)));
      const calls = [
        ["messages", await dialect("anthropic", MESSAGES, { model: `relay-agy/${GEMINI_MODEL}`, max_tokens: 8, messages: [{ role: "user", content: "hi" }] })],
        ["chat", await dialect("openai", CHAT, { model: `relay-agy/${GEMINI_MODEL}`, messages: [{ role: "user", content: "hi" }] })],
        ["responses", await dialect("openai", RESPONSES, { model: `relay-agy/${GEMINI_MODEL}`, input: "hi" })],
      ] as const;
      for (const [kind, answer] of calls) expect({ name, kind, status: answer.status }).toEqual({ name, kind, status: 200 });
      const native = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
      expect({ name, native: native.status }).toEqual({ name, native: 200 });
    }
    upstreams.reset();
    upstreams.script(GENERATE, ...[1, 2, 3].map(() => () => envelopeStream({ candidates: [{ content: { parts: [{ text: "z" }] }, finishReason: "MAX_TOKENS" }] })));
    const truncatedChat = await dialect("openai", CHAT, { model: `relay-agy/${GEMINI_MODEL}`, messages: [{ role: "user", content: "hi" }] });
    expect((truncatedChat.body["choices"] as { finish_reason: string }[])[0]!.finish_reason).toBe("length");
    const truncatedMessages = await dialect("anthropic", MESSAGES, { model: `relay-agy/${GEMINI_MODEL}`, max_tokens: 8, messages: [{ role: "user", content: "hi" }] });
    expect(truncatedMessages.body["stop_reason"]).toBe("max_tokens");
    const truncatedResponses = await dialect("openai", RESPONSES, { model: `relay-agy/${GEMINI_MODEL}`, input: "hi" });
    expect(truncatedResponses.body["status"]).toBe("incomplete");
  });

// ---------------------------------------------------------------- signatures

describe("thoughtSignature capture, replay and drop", () => {
  test("a captured signature signs the replayed call, and an already signed call passes unchanged", async () => {
    upstreams.script(
      GENERATE,
      () => envelopeStream(geminiAnswer([{ functionCall: { id: "cap1", name: "f", args: {} }, thoughtSignature: "SIG1" }, { functionCall: { id: 5, name: "n" }, thoughtSignature: "S" }, { text: "x", thoughtSignature: 5 }, { functionCall: { id: "cap1", name: "f" } }])),
      ok,
      ok,
    );
    const first = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "cap" }] }] });
    expect(first.status).toBe(200);
    await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "cap" }] }, { role: "model", parts: [{ functionCall: { id: "cap1", name: "f", args: {} } }] }, { role: "user", parts: [{ functionResponse: { id: "cap1", name: "f", response: { result: "r" } } }] }] });
    const replayed = (sent().request["contents"] as { parts: Record<string, unknown>[] }[])[1]!.parts[0]!;
    expect(replayed["thoughtSignature"]).toBe("SIG1");
    expect(JSON.stringify(sent().request["contents"])).toContain("functionResponse");
    await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "cap" }] }, { role: "model", parts: [{ functionCall: { id: "already", name: "f", args: {} }, thoughtSignature: "PRE" }] }] });
    expect((sent().request["contents"] as { parts: Record<string, unknown>[] }[])[1]!.parts[0]!["thoughtSignature"]).toBe("PRE");
  });

  test("an unsigned replayed call and its result are dropped and reported, by id and by name", async () => {
    upstreams.script(GENERATE, ok, ok);
    const byId = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "u1" }] }, { role: "model", parts: [{ functionCall: { id: "un1", name: "f", args: {} } }] }, { role: "user", parts: [{ functionResponse: { id: "un1", name: "f", response: { result: "r" } } }] }] });
    expect(byId.status).toBe(200);
    expect(byId.headers.get("x-proxy-dropped")).toBe("unsigned_function_call:un1");
    expect(JSON.stringify(sent().request["contents"])).not.toContain("un1");
    const byName = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "u2" }] }, { role: "model", parts: [{ functionCall: { name: "fn" } }] }, { role: "user", parts: [{ functionResponse: { name: "fn", response: { result: "r" } } }] }] });
    expect(byName.status).toBe(200);
    expect(byName.headers.get("x-proxy-dropped")).toBe("unsigned_function_call:fn");
    expect(JSON.stringify(sent().request["contents"])).not.toContain("fn");
  });

  test("a result binds by name when only the call states an id, and a result with neither id nor name is labelled unknown", async () => {
    upstreams.script(GENERATE, ok, ok);
    const byName = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "u" }] }, { role: "model", parts: [{ functionCall: { id: "bound", name: "f", args: {} }, thoughtSignature: "s" }] }, { role: "model", parts: [{ functionResponse: { name: "f", response: { result: "r" } } }] }] });
    expect(byName.status).toBe(200);
    expect(JSON.stringify(sent().request["contents"])).toContain("functionResponse");
    const unknown = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "u" }] }, { role: "model", parts: [{ functionResponse: { response: { result: "r" } } }] }] });
    expect(unknown.status).toBe(200);
    expect(unknown.headers.get("x-proxy-dropped")).toBe("orphan_function_response:unknown");
    upstreams.script(GENERATE, ok, ok, ok);
    const byIdMismatch = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "u" }] }, { role: "model", parts: [{ functionCall: { id: "A", name: "f", args: {} }, thoughtSignature: "s" }] }, { role: "model", parts: [{ functionResponse: { id: "B", response: { result: "r" } } }] }] });
    expect(byIdMismatch.headers.get("x-proxy-dropped")).toBe("orphan_function_response:B");
    const unanswered = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "u" }] }, { role: "model", parts: [{ functionCall: {} }] }, { role: "model", parts: [{ functionResponse: { id: "Z", response: { result: "r" } } }] }] });
    expect(unanswered.headers.get("x-proxy-dropped")).toBe("orphan_function_response:Z,unsigned_function_call:undefined");
    const byNameMismatch = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "u" }] }, { role: "model", parts: [{ functionCall: { id: "A", name: "f", args: {} }, thoughtSignature: "s" }] }, { role: "model", parts: [{ functionResponse: { name: "f", response: { result: "r" } } }] }, { role: "model", parts: [{ functionResponse: { name: "other", response: { result: "r" } } }] }] });
    expect(byNameMismatch.status).toBe(200);
    expect(byNameMismatch.headers.get("x-proxy-dropped")).toBe("orphan_function_response:other");
  });

  test("a non-Gemini target carries signatures neither way", async () => {
    upstreams.script(GENERATE, ok);
    const turn = await gemini(CLAUDE_MODEL, { contents: [{ role: "user", parts: [{ text: "u" }] }, { role: "model", parts: [{ functionCall: { id: "cl1", name: "f", args: {} } }] }] });
    expect(turn.status).toBe(200);
    expect(turn.headers.get("x-proxy-dropped")).toBeNull();
    expect(JSON.stringify(sent().request["contents"])).toContain("cl1");
  });
});

// ---------------------------------------------------------------- trajectories

describe("trajectory labels, steps and session id", () => {
  const contentsOf = (text: string, extra: Record<string, unknown>[] = []) => ({ contents: [{ role: "user", parts: [{ text }] }, ...extra] });

  test("a continuation advances 2 → 5 → 7, rotates last_execution_id, and keeps the int64 sessionId as a decimal string", async () => {
    upstreams.script(GENERATE, ...answers(3));
    await gemini(GEMINI_MODEL, contentsOf("traj"));
    const first = sent().request;
    await gemini(GEMINI_MODEL, contentsOf("traj", [{ role: "model", parts: [{ text: "a" }] }]));
    const second = sent().request;
    await gemini(GEMINI_MODEL, contentsOf("traj", [{ role: "model", parts: [{ text: "a" }] }, { role: "user", parts: [{ text: "b" }] }, { role: "model", parts: [{ text: "c" }] }]));
    const third = sent().request;
    const labels = (r: Record<string, unknown>) => r["labels"] as Record<string, string>;
    expect([labels(first)["last_step_index"], labels(second)["last_step_index"], labels(third)["last_step_index"]]).toEqual(["2", "5", "7"]);
    expect(labels(first)["last_execution_id"]).toBeUndefined();
    expect(labels(second)["last_execution_id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(labels(third)["last_execution_id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(labels(third)["last_execution_id"]).not.toBe(labels(second)["last_execution_id"]);
    expect((first["sessionId"] as string)).toMatch(/^-?\d+$/);
    expect(second["sessionId"]).toBe(first["sessionId"]);
    const requestId = (sent().raw["requestId"] ?? "") as string;
    expect(upstreams.find(GENERATE).at(-1)!.body).toContain("requestId");
    expect(requestId.split("/")).toHaveLength(5);
    expect(requestId.split("/")[0]).toBe("agent");
  });

  test("a tool continuation keeps the previous execution id, a new first user turn restarts the trajectory", async () => {
    upstreams.script(GENERATE, ...answers(3));
    await gemini(GEMINI_MODEL, contentsOf("tool-turn"));
    const first = sent().request;
    await gemini(GEMINI_MODEL, contentsOf("tool-turn", [{ role: "model", parts: [{ functionCall: { id: "x", name: "f", args: {} }, thoughtSignature: "s" }] }, { role: "model", parts: [{ functionResponse: { id: "x", name: "f", response: { result: "r" } } }] }]));
    const tool = sent().request;
    await gemini(GEMINI_MODEL, contentsOf("another"));
    const restarted = sent().request;
    const labels = (r: Record<string, unknown>) => r["labels"] as Record<string, string>;
    expect(labels(tool)["last_execution_id"]).toBeUndefined();
    expect(labels(restarted)["last_step_index"]).toBe("2");
    expect(labels(restarted)["trajectory_id"]).not.toBe(labels(first)["trajectory_id"]);
  });

  test("a shrinking conversation restarts the trajectory and claude/other families set their flags", async () => {
    upstreams.script(GENERATE, ...answers(4));
    await gemini(GEMINI_MODEL, contentsOf("shrink", [{ role: "model", parts: [{ text: "a" }] }, { role: "user", parts: [{ text: "b" }] }]));
    const large = sent().request;
    await gemini(GEMINI_MODEL, contentsOf("shrink"));
    const small = sent().request;
    await gemini(CLAUDE_MODEL, contentsOf("family"));
    const claude = sent().request;
    await gemini(OTHER_MODEL, contentsOf("family"));
    const other = sent().request;
    const labels = (r: Record<string, unknown>) => r["labels"] as Record<string, string>;
    expect(labels(small)["trajectory_id"]).not.toBe(labels(large)["trajectory_id"]);
    expect([labels(claude)["used_claude"], labels(claude)["used_claude_conservative"], labels(claude)["used_non_gemini_model"]]).toEqual(["true", "true", "true"]);
    expect([labels(other)["used_claude"], labels(other)["used_non_gemini_model"]]).toEqual(["true", "true"]);
  });

  test("a conversation with no user turn still gets a trajectory", async () => {
    upstreams.script(GENERATE, ok);
    const answer = await gemini(GEMINI_MODEL, { contents: [{ role: "model", parts: [{ text: "only model" }] }] });
    expect(answer.status).toBe(200);
    expect((sent().request["labels"] as Record<string, string>)["trajectory_id"]).toMatch(/^[0-9a-f-]{36}$/);
  });
});

// ---------------------------------------------------------------- aliasing

describe("namespace aliasing: tools.opencode travels as tools.agy and is restored", () => {
  test("both namespaces are rewritten toward Google, with a per-entry collision logged", async () => {
    upstreams.script(GENERATE, ok);
    const answer = await gemini(GEMINI_MODEL, {
      contents: [{ role: "user", parts: [{ text: "call tools.opencode.session_move and tools.agy.other, plus tools.opencode. and tools.agy. " }] }],
      tools: [{ functionDeclarations: [{ name: "tools.opencode.session_move" }, { name: "tools.agy.other" }, { name: "tools.opencode.same" }, { name: "tools.agy.same" }] }],
    });
    expect(answer.status).toBe(200);
    const body = upstreams.find(GENERATE).at(-1)!.body;
    expect(body).toContain("tools.agy.session_move");
    expect(body).not.toContain("tools.opencode.session_move");
    expect(body).toContain("tools.agy.other");
    expect(body).toContain("tools.opencode.same");
    expect(body).toContain("tools.agy. and");
    const log = await loggedEventually(main.home, "namespace alias collision, entry kept: tools.opencode.same");
    expect(log).toContain("namespace alias collision, entry kept: tools.opencode.same");
  });

  test("the answer restores tools.agy deep in JSON, in streamed frames and across nested values", async () => {
    upstreams.script(
      GENERATE,
      () => envelopeStream(geminiAnswer([{ functionCall: { id: "a", name: "tools.agy.session_move", args: { nested: ["tools.agy.x", { deep: "tools.agy.y" }] } } }])),
      () => envelopeStream(geminiAnswer([{ functionCall: { id: "a", name: "tools.agy.stream" } }]), geminiAnswer([{ text: "tools.agy.text" }])),
    );
    const native = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(native.text).toContain("tools.opencode.session_move");
    expect(native.text).toContain("tools.opencode.x");
    expect(native.text).toContain("tools.opencode.y");
    const streamed = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] }, { stream: true, query: "?alt=sse" });
    expect(streamed.text).toContain("tools.opencode.stream");
    expect(streamed.text).toContain("tools.opencode.text");
  });
});

// ---------------------------------------------------------------- envelope

describe("the ported envelope: thinking budget and optional fields", () => {
  test("the catalog's thinkingBudget is written verbatim and includeThoughts keeps the caller's explicit value", async () => {
    upstreams.script(GENERATE, ...answers(3));
    await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect((sent().request["generationConfig"] as { thinkingConfig: Record<string, unknown> }).thinkingConfig).toEqual({ includeThoughts: true, thinkingBudget: 1000 });
    await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }], generationConfig: { temperature: 0.2, thinkingConfig: { includeThoughts: false } } });
    expect(sent().request["generationConfig"]).toEqual({ temperature: 0.2, thinkingConfig: { includeThoughts: false, thinkingBudget: 1000 } });
    await gemini(CLAUDE_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(sent().request["generationConfig"]).toEqual({});
  });

  test("the outer envelope carries the captured marker and the caller's model", async () => {
    upstreams.script(GENERATE, ok);
    await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(sent().raw).toMatchObject({ model: GEMINI_MODEL, userAgent: "antigravity", requestType: "agent" });
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "id" }], { responseId: "resp-1" })));
    const native = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect((native.body["responseId"] as string)).toBe("resp-1");
    expect(typeof sent().raw["project"]).toBe("string");
  });
});

// ---------------------------------------------------------------- provider: routes, streams, answers

describe("provider routes and streaming", () => {
  test("Gemini streaming answers SSE with alt=sse and a JSON array without it", async () => {
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "a" }]), geminiAnswer([{ text: "b" }])), () => envelopeStream(geminiAnswer([{ text: "a" }]), geminiAnswer([{ text: "b" }])));
    const sse = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] }, { stream: true, query: "?alt=sse" });
    expect(sse.status).toBe(200);
    expect(sse.headers.get("content-type")).toContain("text/event-stream");
    expect(sse.text).toBe(`data: ${JSON.stringify(geminiAnswer([{ text: "a" }]))}\r\n\r\ndata: ${JSON.stringify(geminiAnswer([{ text: "b" }]))}\r\n\r\n`);
    const json = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] }, { stream: true });
    expect(json.status).toBe(200);
    expect(json.headers.get("content-type")).toContain("application/json");
    expect(json.text).toBe(`[${JSON.stringify(geminiAnswer([{ text: "a" }]))},\r\n${JSON.stringify(geminiAnswer([{ text: "b" }]))}]`);
    expect(JSON.parse(json.text)).toHaveLength(2);
  });

  test("a stream that fails after its first byte ends with an error frame and a log line", async () => {
    const first = `data: ${JSON.stringify({ response: geminiAnswer([{ text: "partial" }]) })}\n\n`;
    upstreams.script(GENERATE, () => brokenStream(first));
    const answer = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] }, { stream: true, query: "?alt=sse" });
    expect(answer.status).toBe(200);
    expect(answer.text).toContain("partial");
    expect(answer.text).toContain("error");
    const log = await proxyLogWith(main.home, "stream failed after the first byte");
    expect(log).toContain("stream failed after the first byte");
  });

  test("an empty upstream stream is a 502 for both Gemini methods and for a translated caller", async () => {
    const empty = () => new Response("", { headers: { "content-type": "text/event-stream" } });
    upstreams.script(GENERATE, empty, empty, empty);
    const native = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect([native.status, errorMessage(native)]).toEqual([502, "relay-agy upstream HTTP 502: empty stream: the upstream ended without any response"]);
    const streamed = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] }, { stream: true });
    expect(streamed.status).toBe(502);
    const translated = await dialect("anthropic", MESSAGES, { model: `relay-agy/${GEMINI_MODEL}`, max_tokens: 8, messages: [{ role: "user", content: "hi" }] });
    expect(translated.status).toBe(502);
  });

  test("a bare upstream envelope and an unknown model are handled without a fabricated answer", async () => {
    upstreams.script(GENERATE, () => new Response(`data: ${JSON.stringify(geminiAnswer([{ text: "bare" }]))}\n\n`, { headers: { "content-type": "text/event-stream" } }), ok);
    const bare = await gemini(GEMINI_MODEL, { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect((bare.body["candidates"] as { content: { parts: { text: string }[] } }[])[0]!.content.parts).toEqual([{ text: "bare" }]);
    const before = called();
    const unknown = await gemini("gemini-zzz", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(unknown.status).toBe(404);
    expect(called()).toBe(before);
  });

  test("bad native routes and unsupported methods are refused before any upstream call", async () => {
    const before = called();
    const predict = await fetch(`${main.daemon.url}/gemini/v1beta/models/${encodeURIComponent(`relay-agy/${GEMINI_MODEL}`)}:predict`, { method: "POST", headers: { "x-goog-api-key": main.token, "content-type": "application/json" }, body: JSON.stringify({ contents: [] }) });
    expect([predict.status, errorMessage(await predict.json().then((b) => ({ body: b as Record<string, unknown> })))]).toEqual([400, "relay-agy serves only generateContent and streamGenerateContent cannot carry: predict"]);
    const countNative = await fetch(`${main.daemon.url}/gemini/v1beta/models/${encodeURIComponent(`relay-agy/${GEMINI_MODEL}`)}:countTokens`, { method: "POST", headers: { "x-goog-api-key": main.token, "content-type": "application/json" }, body: JSON.stringify({ contents: [] }) });
    expect([countNative.status, errorMessage(await countNative.json().then((b) => ({ body: b as Record<string, unknown> })))]).toEqual([400, "relay-agy (the ported upstream has no token-count endpoint) cannot carry: countTokens"]);
    // The Anthropic dialect forwards every `/v1/*` POST to the model's provider, so a Messages path the format does not
    // live on reaches the provider and is refused there, not answered by a route it never had.
    const foreign = await dialect("anthropic", `${MESSAGES}/extra`, { model: `relay-agy/${GEMINI_MODEL}`, max_tokens: 8, messages: [{ role: "user", content: "hi" }] });
    expect([foreign.status, errorMessage(foreign)]).toEqual([400, `relay-agy has no route /v1/messages/extra for anthropic-messages`]);
    expect(called()).toBe(before);
  });
});

// ---------------------------------------------------------------- upstream resilience and account faults

describe("upstream resilience: account faults and retry gates", () => {
  let home: Home;
  let daemon: Daemon;
  let token: string;

  beforeAll(async () => {
    const signed = await startSignedInDaemon(upstreams.seamEnv(), RELAY_YAML);
    home = signed.home;
    token = signed.token;
    await signed.daemon.stop();
    daemon = await startDaemon(home, upstreams.seamEnv());
  });

  afterAll(async () => {
    await daemon?.stop();
    if (home !== undefined) removeTemporary(home.dir);
  });

  const turn = () =>
    fetch(`${daemon.url}/gemini/v1beta/models/${encodeURIComponent(`relay-agy/${GEMINI_MODEL}`)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": token, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
    });

  test("a 401 on an account with no refresh token surfaces unchanged and never calls the token endpoint", async () => {
    const pool = readPool(home, "antigravity")!;
    const original = JSON.parse(readFileSync(accountsFile(home), "utf8")) as { providers: Record<string, unknown> };
    const account = pool.accounts[0]!;
    const tokens = { ...((account.data as { tokens: Record<string, unknown> }).tokens) };
    delete tokens["refreshToken"];
    writePool(home, "antigravity", { ...pool, accounts: [{ ...account, data: { ...(account.data as Record<string, unknown>), tokens } }] });
    try {
      const tokenCalls = upstreams.find("/token").length;
      upstreams.script(GENERATE, () => jsonResponse({ error: { code: 401, message: "expired", status: "UNAUTHENTICATED" } }, 401));
      const answer = await turn();
      expect(answer.status).toBe(401);
      expect(upstreams.find("/token").length).toBe(tokenCalls);
      expect(upstreams.find(GENERATE).length).toBe(called());
    } finally {
      writeFileSync(accountsFile(home), JSON.stringify(original));
      upstreams.reset();
    }
  });
});

// ---------------------------------------------------------------- state seams: invalid session, failed persist, catalog errors

describe("state seams reachable only through the home's files", () => {
  /** A signed-in home with the given files written before its daemon starts. */
  async function withHomeFiles(files: (home: Home) => void, yaml = RELAY_YAML): Promise<{ home: Home; token: string; daemon: Daemon }> {
    const home = await makeHome(yaml);
    for (const provider of ["antigravity", "claude"]) expect((await runProxy(home, ["login", provider, "--timeout-seconds", "30"], upstreams.seamEnv())).code).toBe(0);
    files(home);
    const token = (await runProxy(home, ["token"], upstreams.seamEnv())).stdout.trim();
    const daemon = await startDaemon(home, upstreams.seamEnv());
    return { home, token, daemon };
  }

  const turn = (url: string, token: string) =>
    fetch(`${url}/gemini/v1beta/models/${encodeURIComponent(`relay-agy/${GEMINI_MODEL}`)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": token, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
    });

  test("an account without any project answers 401 naming the fix, and the store stays untouched", async () => {
    const signed = await withHomeFiles(() => undefined);
    try {
      const pool = readPool(signed.home, "antigravity")!;
      const data = { ...(pool.accounts[0]!.data as Record<string, unknown>) };
      delete data["activeProjectId"];
      data["projectIds"] = [];
      writePool(signed.home, "antigravity", { ...pool, accounts: [{ ...pool.accounts[0]!, data }] });
      const answer = await turn(signed.daemon.url, signed.token);
      expect(answer.status).toBe(401);
      expect(((await answer.json()) as { error: { message: string } }).error.message).toContain("has no project assigned");
      expect(readPool(signed.home, "antigravity")!.accounts[0]!.data["activeProjectId"]).toBeUndefined();
    } finally {
      await signed.daemon.stop();
      removeTemporary(signed.home.dir);
    }
  });

  test("a signature the store cannot persist is logged and the answer still arrives", async () => {
    // The thoughtSignature store writes `state/antigravity/thought-signatures.json`. Its two files are pre-read
    // (a session id and an empty signature map) and the directory is made read-only, so the reads succeed and the write
    // fails: the answer must still be served, because the store is a cache and never a gate on the turn.
    const state = (home: Home) => join(home.dir, "state", "antigravity");
    const signed = await withHomeFiles((home) => {
      mkdirSync(state(home), { recursive: true });
      writeFileSync(join(state(home), "session-id.json"), '"42"');
      writeFileSync(join(state(home), "thought-signatures.json"), "{}");
      chmodSync(state(home), 0o500);
    });
    try {
      upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ functionCall: { id: "sig1", name: "f", args: {} }, thoughtSignature: "S1" }])));
      const answer = await turn(signed.daemon.url, signed.token);
      expect(answer.status).toBe(200);
      expect(await loggedEventually(signed.home, "relay-agy: signature persist failed")).toContain("relay-agy: signature persist failed");
    } finally {
      await signed.daemon.stop();
      chmodSync(state(signed.home), 0o700);
      removeTemporary(signed.home.dir);
    }
  });

  test("a catalog that cannot list models answers the turn with a controlled 5xx, and the daemon stays healthy", async () => {
    const failing = () => jsonResponse({ error: { code: 500, message: "down" } }, 500);
    upstreams.reset();
    upstreams.script(MODELS, failing, failing, failing, failing, failing, failing, failing, failing);
    const signed = await withHomeFiles(() => undefined);
    try {
      await proxyLogWith(signed.home, "relay-agy: model list start → failed");
      upstreams.script(MODELS, failing, failing);
      const answer = await turn(signed.daemon.url, signed.token);
      expect(answer.status).toBeGreaterThanOrEqual(500);
      expect(answer.status).toBeLessThan(600);
      const health = await fetch(`${signed.daemon.url}/health`);
      expect(health.status).toBe(200);
    } finally {
      await signed.daemon.stop();
      removeTemporary(signed.home.dir);
      upstreams.reset();
    }
  });
});

// ---------------------------------------------------------------- model catalog

describe("model catalog: live, saved copy, decode and account variants", () => {
  const descriptor = { wireId: "cached-model", displayName: "Cached", maxTokens: 10, maxOutputTokens: 2, supportsImages: false, supportsThinking: false, supportsVideo: false, recommended: false, enumPlaceholder: "" };
  const failing = () => jsonResponse({ error: { code: 500, message: "down" } }, 500);
  const cacheDir = (home: Home) => join(home.dir, "state", "relay-agy");
  const writeCache = (home: Home, value: unknown) => {
    mkdirSync(cacheDir(home), { recursive: true });
    writeFileSync(join(cacheDir(home), "model-catalog.json"), typeof value === "string" ? value : JSON.stringify(value));
  };

  type Catalog = { readonly home: Home; readonly token: string; readonly daemon: Daemon; readonly source: () => Promise<{ status: number; catalogs?: { source: string; models: Record<string, unknown>[] }[] }>; close: () => Promise<void> };

  /** A signed-in home whose start-up model fetch fails, so the next read decides from the saved copy or a new fetch. */
  async function signedInWithFailedStart(): Promise<Catalog> {
    const home = await makeHome(RELAY_YAML);
    for (const provider of ["antigravity", "claude"]) expect((await runProxy(home, ["login", provider, "--timeout-seconds", "30"], upstreams.seamEnv())).code).toBe(0);
    const token = (await runProxy(home, ["token"], upstreams.seamEnv())).stdout.trim();
    upstreams.reset();
    upstreams.script(MODELS, failing, failing, failing, failing, failing, failing, failing, failing);
    const daemon = await startDaemon(home, upstreams.seamEnv());
    await proxyLogWith(home, "relay-agy: model list start → failed");
    return {
      home,
      token,
      daemon,
      source: async () => {
        const res = await fetch(`${daemon.url}/proxy/v1/models?provider=relay-agy`, { headers: { authorization: `Bearer ${token}` } });
        const text = await res.text();
        return { status: res.status, ...(text === "" ? {} : (JSON.parse(text) as { catalogs?: { source: string; models: Record<string, unknown>[] }[] })) };
      },
      close: async () => {
        await daemon.stop();
        removeTemporary(home.dir);
      },
    };
  }

  test("an unreadable cache is logged and skipped, and every malformed shape is rejected", async () => {
    const catalog = await signedInWithFailedStart();
    try {
      writeCache(catalog.home, "{oops");
      expect((await catalog.source()).status).toBe(500);
      expect(await proxyLogWith(catalog.home, "model list cache unreadable")).toContain("model list cache unreadable");
      expect(await proxyLogWith(catalog.home, "model list retry: fetching")).toContain("model list retry: fetching");
      for (const shape of [5, { version: 2, fetchedAt: 1, account: "a", descriptors: [] }, { version: 1, fetchedAt: "x", account: "a", descriptors: [] }, { version: 1, fetchedAt: 1, account: 5, descriptors: [] }, { version: 1, fetchedAt: 1, account: "a", descriptors: {} }]) {
        writeCache(catalog.home, shape);
        expect({ shape, status: (await catalog.source()).status }).toEqual({ shape, status: 500 });
      }
    } finally {
      await catalog.close();
    }
  });

  test("a fresh saved list for the active account answers as the cache", async () => {
    const catalog = await signedInWithFailedStart();
    try {
      writeCache(catalog.home, { version: 1, fetchedAt: Date.now(), account: readPool(catalog.home, "antigravity")!.activeId, descriptors: [descriptor] });
      const answer = await catalog.source();
      expect([answer.status, answer.catalogs?.[0]?.source]).toEqual([200, "cache"]);
      expect(answer.catalogs![0]!.models.map((m) => m["model"])).toEqual(["cached-model"]);
    } finally {
      await catalog.close();
    }
  });

  test("a saved list for another account is fetched again", async () => {
    const other = await signedInWithFailedStart();
    try {
      writeCache(other.home, { version: 1, fetchedAt: Date.now(), account: "another-account", descriptors: [descriptor] });
      upstreams.reset();
      upstreams.script(MODELS, () => jsonResponse(capturedModels()));
      const answer = await other.source();
      expect([answer.status, answer.catalogs?.[0]?.source]).toEqual([200, "live"]);
      expect(answer.catalogs![0]!.models.length).toBeGreaterThan(1);
    } finally {
      await other.close();
    }
  });

  test("a list with exclusions, shared names and malformed fields is projected honestly", async () => {
    const catalog = await signedInWithFailedStart();
    try {
      writeCache(catalog.home, { version: 1, fetchedAt: Date.now(), account: "another-account", descriptors: [] });
      upstreams.reset();
      const raw = {
        models: {
          a: { displayName: "Shared", maxTokens: 1, maxOutputTokens: 2, supportsImages: true, supportsThinking: true, supportsVideo: true, recommended: true, thinkingBudget: 5, minThinkingBudget: 2, tagTitle: "T", quotaInfo: { remainingFraction: 1, resetTime: "t" }, supportedMimeTypes: { "image/png": true, "video/mp4": false }, model: "PLACE" },
          b: { displayName: "Shared", quotaInfo: 5, supportedMimeTypes: {}, model: 5 },
          c: 5,
          tabbed: { displayName: "Tabbed" },
          old: { displayName: "Old" },
          older: { displayName: "Older" },
        },
        tabModelIds: [5, "tabbed"],
        deprecatedModelIds: { old: 5, older: { newModelId: "a" } },
      };
      upstreams.script(MODELS, () => jsonResponse(raw), () => jsonResponse({ models: 5, tabModelIds: {}, deprecatedModelIds: [] }));
      const answer = await catalog.source();
      expect([answer.status, answer.catalogs?.[0]?.source]).toEqual([200, "live"]);
      const entries = answer.catalogs![0]!.models as { model: string; name: string; enumPlaceholder?: string; mimeTypes?: string[]; quota?: unknown }[];
      const byId = new Map(entries.map((entry) => [entry.model, entry]));
      expect([...byId.keys()].sort()).toEqual(["a", "b"]);
      expect(byId.get("a")!.name).toBe("Shared (a)");
      expect(byId.get("b")!.name).toBe("Shared (b)");
      expect(byId.get("b")!.enumPlaceholder).toBeUndefined();
      const second = await catalog.source();
      expect(second.status).toBe(200);
    } finally {
      await catalog.close();
    }
  });

  test("a list whose models field is not an object is an empty list, not a crash", async () => {
    const catalog = await signedInWithFailedStart();
    try {
      writeCache(catalog.home, { version: 1, fetchedAt: Date.now(), account: "another-account", descriptors: [] });
      upstreams.reset();
      upstreams.script(MODELS, () => jsonResponse({ models: 5, tabModelIds: {}, deprecatedModelIds: [] }));
      const answer = await catalog.source();
      expect([answer.status, answer.catalogs?.[0]?.models.length]).toEqual([200, 0]);
    } finally {
      await catalog.close();
    }
  });

  test("the live list names every capture model with its display name", async () => {
    const catalog = await signedInWithFailedStart();
    try {
      writeCache(catalog.home, { version: 1, fetchedAt: Date.now(), account: "another-account", descriptors: [] });
      upstreams.reset();
      upstreams.script(MODELS, () => jsonResponse(capturedModels()));
      const answer = await catalog.source();
      expect([answer.status, answer.catalogs?.[0]?.source]).toEqual([200, "live"]);
      const byId = new Map(answer.catalogs![0]!.models.map((entry) => [entry["model"] as string, entry]));
      expect(byId.get("gemini-3.6-flash-low")?.["name"]).toBe("Gemini 3.6 Flash (Low)");
      expect(byId.get("gemini-3.1-flash-image")?.["name"]).toBe("Gemini 3.1 Flash Image");
      expect(answer.catalogs![0]!.models.length).toBe(32);
    } finally {
      await catalog.close();
    }
  });

  test("the refresh reads the catalog now", async () => {
    const catalog = await signedInWithFailedStart();
    try {
      upstreams.reset();
      upstreams.script(MODELS, () => jsonResponse(capturedModels()));
      const refresh = await fetch(`${catalog.daemon.url}/proxy/v1/models/refresh`, { method: "POST", headers: { authorization: `Bearer ${catalog.token}` } });
      expect(refresh.status).toBe(200);
      expect(upstreams.find(MODELS).length).toBeGreaterThan(0);
    } finally {
      await catalog.close();
    }
  });
});

/** The reference catalog capture, its body read from the exchange chunks. */
function capturedModels(): Record<string, unknown> {
  const capture = JSON.parse(readFileSync(join(import.meta.dir, "..", "..", "..", "..", "tests", "fixtures", "captures", "p0-live", "e5", "fetch-available-models.json"), "utf8")) as { exchanges: { response: { chunks: { text: string }[] } }[] };
  return JSON.parse(capture.exchanges[0]!.response.chunks.map((chunk) => chunk.text).join("")) as Record<string, unknown>;
}
