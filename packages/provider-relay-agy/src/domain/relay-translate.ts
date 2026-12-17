// The relay-agy translators: an Anthropic Messages, OpenAI Chat or OpenAI Responses caller turn becomes the ported
// envelope draft, and the measured Gemini answer becomes the caller's own answer shape. A Gemini caller passes
// through unchanged: its format is already the envelope's.
//
// Evidence and provenance (never guessed):
//   - request and answer fields per format: docs/reference/2026-10-17-19-26-format-fields.md §1–§4 and the vendor
//     specs docs/reference/specs/{anthropic-messages.md,openai-openapi.yaml,gemini-generate-content.md};
//   - the cell's refusal set, law 7 (a run of functionResponse parts rides in a model-role content) and law 6
//     (a functionCall on a non-Gemini target needs an id, minted as `ap_call_<n>`): the measured cell in this
//     repository, packages/provider-antigravity/src/domain/native-gemini.ts and AGENTS.md §3. The decisions are
//     copied here with this comment because provider-relay-agy never imports another provider's domain;
//   - the answer is the public GenerateContentResponse read from the stream (same spec), so the reader below maps
//     candidates[0].content.parts, finishReason and usageMetadata.
//
// Strict translation (AGENTS.md §4): an unknown or untranslatable field refuses 400 before any side effect; with
// x-proxy-lossy it is omitted instead and reported in `dropped`. Nothing is dropped silently.
import { InvalidRequestError, UnsupportedFeatureError } from "@accounts-proxy/core/domain/errors.ts";
import type {
  RelayContent,
  RelayPart,
  RelaySystemInstruction,
  RelayTool,
  RelayToolConfig,
} from "@accounts-proxy/provider-relay-agy/domain/relay-envelope.ts";
import type { RelayTurn } from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";

export type CallerFormat = "anthropic-messages" | "openai-chat" | "openai-responses" | "gemini";

export type TranslateOptions = { readonly lossy: boolean };

/** Everything `buildEnvelope` needs except the trajectory (labels, sessionId), which the provider adds later. */
export type TurnDraft = {
  readonly contents: readonly RelayContent[];
  readonly systemInstruction?: RelaySystemInstruction;
  readonly tools?: readonly RelayTool[];
  readonly toolConfig?: RelayToolConfig;
  readonly generationConfig: Readonly<Record<string, unknown>>;
  /** The conversation in the shape `TrajectoryState.begin` reads. */
  readonly turns: readonly RelayTurn[];
  /** Features omitted under x-proxy-lossy (always empty without it: they refuse instead). */
  readonly dropped: readonly string[];
};

export type AnswerSource = {
  /** The caller-facing model id the answer names. */
  readonly model: string;
  /** The answer id (the upstream responseId, or a stable id the provider supplies). */
  readonly id: string;
  /** Unix seconds supplied by the caller (this module has no clock). */
  readonly createdAt: number;
  readonly response: Record<string, unknown>;
};

const TARGET = "relay-agy";

// ---------------------------------------------------------------- request direction

const MESSAGES_KEYS = new Set([
  "model", "messages", "system", "max_tokens", "temperature", "top_p", "top_k", "stop_sequences", "stream", "tools", "tool_choice",
]);
const CHAT_KEYS = new Set([
  "model", "messages", "max_tokens", "max_completion_tokens", "temperature", "top_p", "stop", "stream", "tools", "tool_choice",
]);
const RESPONSES_KEYS = new Set([
  "model", "input", "instructions", "max_output_tokens", "temperature", "top_p", "stream", "tools", "tool_choice", "store",
]);
const GEMINI_KEYS = new Set(["contents", "systemInstruction", "tools", "toolConfig", "generationConfig"]);
const MESSAGES_TOOL_KEYS = new Set(["name", "description", "input_schema"]);
const CHAT_FUNCTION_KEYS = new Set(["name", "description", "parameters"]);
const RESPONSES_TOOL_KEYS = new Set(["type", "name", "description", "parameters"]);

/** Tool-choice names the cell accepts; `none` and a forced named tool are refused (only AUTO/VALIDATED travel). */
const TOOL_MODES: Readonly<Record<string, string>> = { auto: "AUTO", any: "VALIDATED", required: "VALIDATED" };

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function ensureObject(value: unknown, where: string): Record<string, unknown> {
  if (!isObject(value)) throw new InvalidRequestError(`${where} must be an object`);
  return value;
}

function ensureString(value: unknown, where: string): string {
  if (typeof value !== "string") throw new InvalidRequestError(`${where} must be a string`);
  return value;
}

function ensureNumber(value: unknown, where: string): number {
  if (typeof value !== "number") throw new InvalidRequestError(`${where} must be a number`);
  return value;
}

function ensureStringArray(value: unknown, where: string): string[] {
  if (!Array.isArray(value)) throw new InvalidRequestError(`${where} must be an array`);
  return value.map((item, index) => ensureString(item, `${where}[${index}]`));
}

/** The strict/lossy decision collector: refuses (throws at the end) or drops and reports. */
class Findings {
  readonly unsupported: string[] = [];
  readonly dropped: string[] = [];
  constructor(private readonly lossy: boolean) {}

  /** Records the feature: dropped and reported under lossy, refused strictly (verify throws). */
  refuse(feature: string): void {
    if (this.lossy) this.dropped.push(feature);
    else this.unsupported.push(feature);
  }

  /** Records a part always dropped, never refused: a tool result whose call is absent has nothing to bind. */
  drop(feature: string): void {
    this.dropped.push(feature);
  }

  verify(): void {
    if (this.unsupported.length > 0) throw new UnsupportedFeatureError([...new Set(this.unsupported)], TARGET);
  }
}

/** Drops every key outside the format's table (lossy) or records it as untranslatable (strict). */
function keepKnown(value: Record<string, unknown>, allowed: ReadonlySet<string>, findings: Findings, where: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (allowed.has(key)) out[key] = entry;
    else findings.refuse(`${where}${key}`);
  }
  return out;
}

/**
 * Adds one message's parts as its own contents: a run of functionResponse parts moves to a model-role content
 * (wire law 7), and each message keeps its own boundary (contents never merge across messages).
 */
function pushMessageParts(contents: { role: "user" | "model"; parts: RelayPart[] }[], role: "user" | "model", parts: readonly RelayPart[]): void {
  let current: { role: "user" | "model"; parts: RelayPart[] } | undefined;
  for (const part of parts) {
    const partRole = part["functionResponse"] !== undefined ? "model" : role;
    if (current === undefined || current.role !== partRole) {
      current = { role: partRole, parts: [] };
      contents.push(current);
    }
    current.parts.push(part);
  }
  if (parts.length === 0) contents.push({ role, parts: [] });
}

/** The conversation in the trajectory's shape: the cell's `turnView` decision, copied with provenance above. */
function turnsOf(contents: readonly RelayContent[]): RelayTurn[] {
  return contents.map((content): RelayTurn => {
    const text = content.parts
      .map((part) => (typeof part["text"] === "string" && part["thought"] !== true ? part["text"] : ""))
      .join("");
    if (content.role === "user") return { role: "user", text };
    if (content.parts.some((part) => part["functionResponse"] !== undefined)) return { role: "tool", text };
    return { role: "assistant", text };
  });
}

/**
 * Consecutive same-role messages become one content (both vendors' documented combining of consecutive turns), but a
 * content carrying functionResponse parts always stands alone: it is the tool result turn the model answers.
 */
function normalizeContents(contents: readonly { readonly role: "user" | "model"; readonly parts: readonly RelayPart[] }[]): RelayContent[] {
  const out: { role: "user" | "model"; parts: RelayPart[] }[] = [];
  for (const content of contents) {
    const standalone = content.role === "model" && content.parts.some((part) => part["functionResponse"] !== undefined);
    const last = out[out.length - 1];
    const lastIsResponse = last !== undefined && last.parts.some((part) => part["functionResponse"] !== undefined);
    if (!standalone && !lastIsResponse && last !== undefined && last.role === content.role) last.parts.push(...content.parts);
    else out.push({ role: content.role, parts: [...content.parts] });
  }
  return out;
}

/** One call already seen in the conversation: its id and name, each when the part states it. */
type IssuedCall = { readonly id?: string; readonly name?: string };

/**
 * True when the response names a call that precedes it: a stated id binds by id (the name cannot orphan a bound
 * result); when either side states no id, a stated name binds by name.
 */
function answersIssuedCall(issued: readonly IssuedCall[], response: Record<string, unknown>): boolean {
  const id = typeof response["id"] === "string" ? response["id"] : undefined;
  const name = typeof response["name"] === "string" ? response["name"] : undefined;
  return issued.some((call) => {
    if (id !== undefined && call.id !== undefined) return call.id === id;
    if (name !== undefined && call.name !== undefined) return call.name === name; // mutation-ignore /Users/mavasbel/Dev/repos/devtools/accounts-proxy/worktrees/feat-relay-agy/packages/provider-relay-agy/src/domain/relay-translate.ts:9379:||: the operator turns the guard into "either side stated"; when exactly one side is stated the guarded body is `call.name === name`, which compares a string with undefined and is therefore false, and the callback then continues to the next call exactly as the unmatched guard did, so `.some` answers the same for every conversation
    return false;
  });
}

/** The dropped-call label: the response's id, else its name, else `unknown`. */
function responseLabel(response: Record<string, unknown>): string {
  if (typeof response["id"] === "string") return response["id"];
  if (typeof response["name"] === "string") return response["name"];
  return "unknown";
}

/**
 * Drops an orphan `functionResponse` — a result whose call never precedes it in the conversation — and reports it.
 * An unsigned call and its result leave (wire law 6); a result with no call at all has nothing to bind and Google
 * refuses it, so it leaves too (abuse record: a forged result never reaches the upstream).
 */
function withoutOrphanResponses(contents: readonly RelayContent[], findings: Findings): RelayContent[] {
  const issued: IssuedCall[] = [];
  const out: RelayContent[] = [];
  for (const content of contents) {
    const parts: RelayPart[] = [];
    for (const part of content.parts) {
      const call = part["functionCall"];
      if (isObject(call)) {
        issued.push({
          ...(typeof call["id"] === "string" ? { id: call["id"] } : {}),
          ...(typeof call["name"] === "string" ? { name: call["name"] } : {}),
        });
        parts.push(part);
        continue;
      }
      const response = part["functionResponse"];
      if (isObject(response) && !answersIssuedCall(issued, response)) {
        findings.drop(`orphan_function_response:${responseLabel(response)}`);
        continue;
      }
      parts.push(part);
    }
    out.push({ role: content.role, parts });
  }
  return out;
}

function systemOf(parts: RelayPart[]): RelaySystemInstruction | undefined {
  return parts.length > 0 ? { role: "user", parts } : undefined;
}

function declarationsOf(declarations: readonly Record<string, unknown>[]): RelayTool[] | undefined {
  return declarations.length > 0 ? [{ functionDeclarations: declarations }] : undefined;
}

function toolConfigOf(mode: unknown, hasTools: boolean, findings: Findings, where: string): RelayToolConfig | undefined {
  if (mode === undefined) return hasTools ? { functionCallingConfig: { mode: "VALIDATED" } } : undefined;
  const mapped = typeof mode === "string" ? TOOL_MODES[mode] : undefined;
  if (mapped === undefined) {
    findings.refuse(`${where} (only auto, any/required travel)`);
    return undefined;
  }
  return { functionCallingConfig: { mode: mapped } };
}

function numberEntry(out: Record<string, unknown>, key: string, value: unknown, where: string): void {
  if (value !== undefined) out[key] = ensureNumber(value, where);
}

function stopEntry(out: Record<string, unknown>, value: unknown, where: string): void {
  if (value !== undefined) out["stopSequences"] = typeof value === "string" ? [value] : ensureStringArray(value, where);
}

// ---------------------------------------------------------------- Anthropic Messages

function anthropicImage(source: unknown, findings: Findings, where: string): RelayPart | undefined {
  const image = ensureObject(source, `${where}.source`);
  if (image["type"] === "base64" && typeof image["media_type"] === "string" && typeof image["data"] === "string") {
    return { inlineData: { mimeType: image["media_type"], data: image["data"] } };
  }
  findings.refuse(`${where}.source (only base64 images travel)`);
  return undefined;
}

function anthropicToolResult(content: unknown, where: string): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) throw new InvalidRequestError(`${where}.content must be a string or an array of text blocks`);
  return content
    .map((block, index) => ensureString(ensureObject(block, `${where}.content[${index}]`)["text"], `${where}.content[${index}].text`))
    .join("\n");
}

function anthropicBlocks(content: unknown, findings: Findings, toolNames: Map<string, string>, where: string): RelayPart[] {
  if (typeof content === "string") return [{ text: content }];
  if (!Array.isArray(content)) throw new InvalidRequestError(`${where}.content must be a string or an array`);
  const parts: RelayPart[] = [];
  content.forEach((raw, index) => {
    const block = ensureObject(raw, `${where}.content[${index}]`);
    const at = `${where}.content[${index}]`;
    if (Object.hasOwn(block, "cache_control")) findings.refuse(`${at}.cache_control`);
    const type = block["type"];
    if (typeof type !== "string") throw new InvalidRequestError(`${at}.type must be a string`);
    if (type === "text") {
      parts.push({ text: ensureString(block["text"], `${at}.text`) });
      return;
    }
    if (type === "image") {
      const image = anthropicImage(block["source"], findings, at);
      if (image !== undefined) parts.push(image);
      return;
    }
    if (type === "tool_use") {
      const id = ensureString(block["id"], `${at}.id`);
      const name = ensureString(block["name"], `${at}.name`);
      const args = ensureObject(block["input"], `${at}.input`);
      toolNames.set(id, name);
      parts.push({ functionCall: { id, name, args } });
      return;
    }
    if (type === "tool_result") {
      const id = ensureString(block["tool_use_id"], `${at}.tool_use_id`);
      const name = toolNames.get(id);
      if (name === undefined) throw new InvalidRequestError(`${at}.tool_use_id answers no tool_use in this conversation`);
      parts.push({ functionResponse: { id, name, response: { result: anthropicToolResult(block["content"], at) } } });
      return;
    }
    findings.refuse(`${at}.${type}`);
  });
  return parts;
}

function anthropicTurn(body: Record<string, unknown>, findings: Findings): TurnDraft {
  const top = keepKnown(body, MESSAGES_KEYS, findings, "");
  if (!Array.isArray(top["messages"])) throw new InvalidRequestError("messages must be an array");
  const contents: { role: "user" | "model"; parts: RelayPart[] }[] = [];
  const toolNames = new Map<string, string>();
  top["messages"].forEach((raw, index) => {
    const message = ensureObject(raw, `messages[${index}]`);
    const role = message["role"];
    if (role !== "user" && role !== "assistant") throw new InvalidRequestError(`messages[${index}].role must be "user" or "assistant"`);
    pushMessageParts(contents, role === "assistant" ? "model" : "user", anthropicBlocks(message["content"], findings, toolNames, `messages[${index}]`));
  });

  const systemParts: RelayPart[] = [];
  const system = top["system"];
  if (typeof system === "string") systemParts.push({ text: system });
  else if (Array.isArray(system)) {
    system.forEach((raw, index) => {
      const block = ensureObject(raw, `system[${index}]`);
      if (block["type"] !== "text") throw new InvalidRequestError(`system[${index}].type must be "text"`);
      systemParts.push({ text: ensureString(block["text"], `system[${index}].text`) });
    });
  } else if (system !== undefined) throw new InvalidRequestError("system must be a string or an array of text blocks");

  const tools = top["tools"];
  let toolList: RelayTool[] | undefined;
  if (tools !== undefined) {
    if (!Array.isArray(tools)) throw new InvalidRequestError("tools must be an array");
    const declarations = tools.map((raw, index) => {
      const tool = keepKnown(ensureObject(raw, `tools[${index}]`), MESSAGES_TOOL_KEYS, findings, `tools[${index}].`);
      const declaration: Record<string, unknown> = { name: ensureString(tool["name"], `tools[${index}].name`) };
      if (tool["description"] !== undefined) declaration["description"] = ensureString(tool["description"], `tools[${index}].description`);
      if (tool["input_schema"] !== undefined) declaration["parameters"] = ensureObject(tool["input_schema"], `tools[${index}].input_schema`);
      return declaration;
    });
    toolList = declarationsOf(declarations);
  }

  const generation: Record<string, unknown> = {};
  if (top["max_tokens"] !== undefined) generation["maxOutputTokens"] = ensureNumber(top["max_tokens"], "max_tokens");
  numberEntry(generation, "temperature", top["temperature"], "temperature");
  if (top["top_p"] !== undefined) generation["topP"] = ensureNumber(top["top_p"], "top_p");
  if (top["top_k"] !== undefined) generation["topK"] = ensureNumber(top["top_k"], "top_k");
  if (top["stop_sequences"] !== undefined) generation["stopSequences"] = ensureStringArray(top["stop_sequences"], "stop_sequences");

  const choice = top["tool_choice"];
  const mode = choice === undefined ? undefined : ensureObject(choice, "tool_choice")["type"];
  const toolConfig = toolConfigOf(mode, toolList !== undefined, findings, "tool_choice");

  const conv: readonly RelayContent[] = contents;
  const systemInstruction = systemOf(systemParts);
  return {
    contents: conv,
    ...(systemInstruction !== undefined ? { systemInstruction } : {}),
    ...(toolList !== undefined ? { tools: toolList } : {}),
    ...(toolConfig !== undefined ? { toolConfig } : {}),
    generationConfig: generation,
    turns: turnsOf(conv),
    dropped: [],
  };
}

// ---------------------------------------------------------------- OpenAI Chat

function chatContentParts(content: unknown, findings: Findings, where: string): RelayPart[] {
  if (content === null || content === undefined) return [];
  if (typeof content === "string") return [{ text: content }];
  if (!Array.isArray(content)) throw new InvalidRequestError(`${where}.content must be a string, null or an array`);
  const parts: RelayPart[] = [];
  content.forEach((raw, index) => {
    const part = ensureObject(raw, `${where}.content[${index}]`);
    const at = `${where}.content[${index}]`;
    if (part["type"] === "text") {
      parts.push({ text: ensureString(part["text"], `${at}.text`) });
      return;
    }
    if (part["type"] === "image_url") {
      const image = ensureObject(part["image_url"], `${at}.image_url`);
      const imagePart = dataImage(ensureString(image["url"], `${at}.image_url.url`), findings, at);
      if (imagePart !== undefined) parts.push(imagePart);
      return;
    }
    findings.refuse(`${at}.${String(part["type"])}`);
  });
  return parts;
}

/** A base64 data URL becomes an inlineData part; any other URL is untranslatable (the cell fetches only fileData). */
function dataImage(url: string, findings: Findings, where: string): RelayPart | undefined {
  const match = /^data:([^;,]+);base64,(.+)$/.exec(url);
  if (match === null) {
    findings.refuse(`${where}.image_url (only a base64 data URL travels)`);
    return undefined;
  }
  return { inlineData: { mimeType: match[1] as string, data: match[2] as string } };
}

function chatToolCalls(value: unknown, where: string): RelayPart[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new InvalidRequestError(`${where}.tool_calls must be an array`);
  return value.map((raw, index) => {
    const at = `${where}.tool_calls[${index}]`;
    const call = ensureObject(raw, at);
    const fn = ensureObject(call["function"], `${at}.function`);
    const id = ensureString(call["id"], `${at}.id`);
    const name = ensureString(fn["name"], `${at}.function.name`);
    const args = parseArguments(ensureString(fn["arguments"], `${at}.function.arguments`), at);
    return { functionCall: { id, name, args } };
  });
}

function parseArguments(source: string, where: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new InvalidRequestError(`${where}: tool arguments are not JSON`);
  }
  return ensureObject(parsed, `${where}: tool arguments`);
}

function chatTools(value: unknown, findings: Findings): RelayTool[] | undefined {
  if (!Array.isArray(value)) throw new InvalidRequestError("tools must be an array");
  const declarations: Record<string, unknown>[] = [];
  value.forEach((raw, index) => {
    const tool = ensureObject(raw, `tools[${index}]`);
    if (tool["type"] !== "function") {
      findings.refuse(`tools[${index}].type`);
      return;
    }
    const fn = keepKnown(ensureObject(tool["function"], `tools[${index}].function`), CHAT_FUNCTION_KEYS, findings, `tools[${index}].function.`);
    const declaration: Record<string, unknown> = { name: ensureString(fn["name"], `tools[${index}].function.name`) };
    if (fn["description"] !== undefined) declaration["description"] = ensureString(fn["description"], `tools[${index}].function.description`);
    if (fn["parameters"] !== undefined) declaration["parameters"] = ensureObject(fn["parameters"], `tools[${index}].function.parameters`);
    declarations.push(declaration);
  });
  return declarationsOf(declarations);
}

function chatTurn(body: Record<string, unknown>, findings: Findings): TurnDraft {
  const top = keepKnown(body, CHAT_KEYS, findings, "");
  if (!Array.isArray(top["messages"])) throw new InvalidRequestError("messages must be an array");
  const contents: { role: "user" | "model"; parts: RelayPart[] }[] = [];
  const systemParts: RelayPart[] = [];
  const toolNames = new Map<string, string>();
  top["messages"].forEach((raw, index) => {
    const message = ensureObject(raw, `messages[${index}]`);
    const role = message["role"];
    const where = `messages[${index}]`;
    if (role === "system") systemParts.push(...chatContentParts(message["content"], findings, where));
    else if (role === "user") pushMessageParts(contents, "user", chatContentParts(message["content"], findings, where));
    else if (role === "assistant") {
      const calls = chatToolCalls(message["tool_calls"], where);
      for (const part of calls) {
        const call = part["functionCall"] as { id: string; name: string };
        toolNames.set(call.id, call.name);
      }
      pushMessageParts(contents, "model", [...chatContentParts(message["content"], findings, where), ...calls]);
    } else if (role === "tool") {
      const id = ensureString(message["tool_call_id"], `${where}.tool_call_id`);
      const name = toolNames.get(id);
      if (name === undefined) throw new InvalidRequestError(`${where}.tool_call_id answers no tool call in this conversation`);
      pushMessageParts(contents, "user", [{ functionResponse: { id, name, response: { result: ensureString(message["content"], `${where}.content`) } } }]);
    } else throw new InvalidRequestError(`${where}.role is not a Chat role`);
  });

  const toolList = top["tools"] === undefined ? undefined : chatTools(top["tools"], findings);
  const creation: Record<string, unknown> = {};
  if (top["max_tokens"] !== undefined) creation["maxOutputTokens"] = ensureNumber(top["max_tokens"], "max_tokens");
  if (top["max_completion_tokens"] !== undefined) creation["maxOutputTokens"] = ensureNumber(top["max_completion_tokens"], "max_completion_tokens");
  numberEntry(creation, "temperature", top["temperature"], "temperature");
  if (top["top_p"] !== undefined) creation["topP"] = ensureNumber(top["top_p"], "top_p");
  stopEntry(creation, top["stop"], "stop");
  const toolConfig = toolConfigOf(top["tool_choice"], toolList !== undefined, findings, "tool_choice");

  const conv: readonly RelayContent[] = contents;
  const systemInstruction = systemOf(systemParts);
  return {
    contents: conv,
    ...(systemInstruction !== undefined ? { systemInstruction } : {}),
    ...(toolList !== undefined ? { tools: toolList } : {}),
    ...(toolConfig !== undefined ? { toolConfig } : {}),
    generationConfig: creation,
    turns: turnsOf(conv),
    dropped: [],
  };
}

// ---------------------------------------------------------------- OpenAI Responses

function responsesContentParts(content: unknown, findings: Findings, where: string): RelayPart[] {
  if (typeof content === "string") return [{ text: content }];
  if (!Array.isArray(content)) throw new InvalidRequestError(`${where}.content must be a string or an array`);
  const parts: RelayPart[] = [];
  content.forEach((raw, index) => {
    const part = ensureObject(raw, `${where}.content[${index}]`);
    const at = `${where}.content[${index}]`;
    if (part["type"] === "input_text" || part["type"] === "output_text") {
      parts.push({ text: ensureString(part["text"], `${at}.text`) });
      return;
    }
    if (part["type"] === "input_image") {
      const imagePart = dataImage(ensureString(part["image_url"], `${at}.image_url`), findings, at);
      if (imagePart !== undefined) parts.push(imagePart);
      return;
    }
    findings.refuse(`${at}.${String(part["type"])}`);
  });
  return parts;
}

function responsesItem(raw: unknown, index: number, findings: Findings, toolNames: Map<string, string>): { readonly role: "system" | "user" | "model"; readonly parts: readonly RelayPart[] } {
  const item = ensureObject(raw, `input[${index}]`);
  const where = `input[${index}]`;
  const type = item["type"];
  if (type === "function_call") {
    const id = ensureString(item["call_id"], `${where}.call_id`);
    const name = ensureString(item["name"], `${where}.name`);
    const args = parseArguments(ensureString(item["arguments"], `${where}.arguments`), where);
    toolNames.set(id, name);
    return { role: "model", parts: [{ functionCall: { id, name, args } }] };
  }
  if (type === "function_call_output") {
    const id = ensureString(item["call_id"], `${where}.call_id`);
    const name = toolNames.get(id);
    if (name === undefined) throw new InvalidRequestError(`${where}.call_id answers no function_call in this conversation`);
    return { role: "user", parts: [{ functionResponse: { id, name, response: { result: ensureString(item["output"], `${where}.output`) } } }] };
  }
  if (type !== undefined && type !== "message") throw new InvalidRequestError(`${where}.type is not a Responses input item`);
  const role = item["role"];
  if (role !== "user" && role !== "assistant" && role !== "system" && role !== "developer") {
    throw new InvalidRequestError(`${where}.role is not a Responses role`);
  }
  const parts = responsesContentParts(item["content"], findings, where);
  return { role: role === "assistant" ? "model" : role === "user" ? "user" : "system", parts };
}

function responsesTools(value: unknown, findings: Findings): RelayTool[] | undefined {
  if (!Array.isArray(value)) throw new InvalidRequestError("tools must be an array");
  const declarations: Record<string, unknown>[] = [];
  value.forEach((raw, index) => {
    const tool = keepKnown(ensureObject(raw, `tools[${index}]`), RESPONSES_TOOL_KEYS, findings, `tools[${index}].`);
    if (tool["type"] !== "function") {
      findings.refuse(`tools[${index}].type`);
      return;
    }
    const declaration: Record<string, unknown> = { name: ensureString(tool["name"], `tools[${index}].name`) };
    if (tool["description"] !== undefined) declaration["description"] = ensureString(tool["description"], `tools[${index}].description`);
    if (tool["parameters"] !== undefined) declaration["parameters"] = ensureObject(tool["parameters"], `tools[${index}].parameters`);
    declarations.push(declaration);
  });
  return declarationsOf(declarations);
}

function responsesTurn(body: Record<string, unknown>, findings: Findings): TurnDraft {
  const top = keepKnown(body, RESPONSES_KEYS, findings, "");
  const store = top["store"];
  if (store !== undefined && store !== false) findings.refuse("store");
  const contents: { role: "user" | "model"; parts: RelayPart[] }[] = [];
  const systemParts: RelayPart[] = [];
  const toolNames = new Map<string, string>();
  const instructions = top["instructions"];
  if (instructions !== undefined) systemParts.push({ text: ensureString(instructions, "instructions") });
  const input = top["input"];
  if (typeof input === "string") pushMessageParts(contents, "user", [{ text: input }]);
  else if (Array.isArray(input)) {
    input.forEach((raw, index) => {
      const item = responsesItem(raw, index, findings, toolNames);
      if (item.role === "system") systemParts.push(...item.parts);
      else pushMessageParts(contents, item.role, item.parts);
    });
  } else throw new InvalidRequestError("input must be a string or an array of items");

  const toolList = top["tools"] === undefined ? undefined : responsesTools(top["tools"], findings);
  const generation: Record<string, unknown> = {};
  if (top["max_output_tokens"] !== undefined) generation["maxOutputTokens"] = ensureNumber(top["max_output_tokens"], "max_output_tokens");
  numberEntry(generation, "temperature", top["temperature"], "temperature");
  if (top["top_p"] !== undefined) generation["topP"] = ensureNumber(top["top_p"], "top_p");
  const toolConfig = toolConfigOf(top["tool_choice"], toolList !== undefined, findings, "tool_choice");

  const conv: readonly RelayContent[] = contents;
  const systemInstruction = systemOf(systemParts);
  return {
    contents: conv,
    ...(systemInstruction !== undefined ? { systemInstruction } : {}),
    ...(toolList !== undefined ? { tools: toolList } : {}),
    ...(toolConfig !== undefined ? { toolConfig } : {}),
    generationConfig: generation,
    turns: turnsOf(conv),
    dropped: [],
  };
}

// ---------------------------------------------------------------- Gemini passthrough

function geminiTurn(body: Record<string, unknown>, findings: Findings): TurnDraft {
  const top = keepKnown(body, GEMINI_KEYS, findings, "");
  if (!Array.isArray(top["contents"])) throw new InvalidRequestError("contents must be an array");
  const contents = top["contents"].map((raw, index) => {
    const content = ensureObject(raw, `contents[${index}]`);
    const role = content["role"] ?? "user";
    if (role !== "user" && role !== "model") throw new InvalidRequestError(`contents[${index}].role must be "user" or "model"`);
    if (!Array.isArray(content["parts"])) throw new InvalidRequestError(`contents[${index}].parts must be an array`);
    content["parts"].forEach((part, partIndex) => ensureObject(part, `contents[${index}].parts[${partIndex}]`));
    return { role: role as "user" | "model", parts: content["parts"] as RelayPart[] };
  });

  const system = top["systemInstruction"];
  if (system !== undefined) ensureObject(system, "systemInstruction");
  const tools = top["tools"];
  if (tools !== undefined && !Array.isArray(tools)) throw new InvalidRequestError("tools must be an array");
  const toolConfig = top["toolConfig"];
  if (toolConfig !== undefined) ensureObject(toolConfig, "toolConfig");
  const generation = top["generationConfig"];
  if (generation !== undefined) ensureObject(generation, "generationConfig");

  return {
    contents,
    ...(system !== undefined ? { systemInstruction: system as RelaySystemInstruction } : {}),
    ...(tools !== undefined ? { tools: tools as RelayTool[] } : {}),
    ...(toolConfig !== undefined ? { toolConfig: toolConfig as RelayToolConfig } : {}),
    generationConfig: (generation as Record<string, unknown> | undefined) ?? {},
    turns: turnsOf(contents),
    dropped: [],
  };
}

/**
 * Request direction: one caller turn in any of the four formats becomes the envelope draft. Gemini passes through
 * unchanged; the other three are mapped field by field, and an untranslatable field refuses 400 (or is dropped under
 * `lossy` and reported).
 */
export function translateTurn(format: CallerFormat, body: unknown, options: TranslateOptions): TurnDraft {
  if (!isObject(body)) throw new InvalidRequestError("request body must be a JSON object");
  const findings = new Findings(options.lossy);
  let draft: TurnDraft;
  if (format === "anthropic-messages") draft = anthropicTurn(body, findings);
  else if (format === "openai-chat") draft = chatTurn(body, findings);
  else if (format === "openai-responses") draft = responsesTurn(body, findings);
  else draft = geminiTurn(body, findings);
  findings.verify();
  const contents = withoutOrphanResponses(format === "gemini" ? draft.contents : normalizeContents(draft.contents), findings);
  return { ...draft, contents, turns: turnsOf(contents), dropped: [...new Set(findings.dropped)] };
}

// ---------------------------------------------------------------- answer direction

type RelayCall = { readonly id: string; readonly name: string; readonly args: Record<string, unknown> };

function candidateOf(response: Record<string, unknown>): Record<string, unknown> | undefined {
  const candidates = response["candidates"];
  if (!Array.isArray(candidates)) return undefined;
  const first = candidates[0];
  return isObject(first) ? first : undefined;
}

/** The candidate's parts; the merged answer always carries an array, because the provider concatenates them. */
function partsOf(candidate: Record<string, unknown> | undefined): RelayPart[] {
  const content = candidate?.["content"];
  if (!isObject(content)) return [];
  return content["parts"] as RelayPart[];
}

function callsOf(parts: readonly RelayPart[]): RelayCall[] {
  const calls: RelayCall[] = [];
  for (const part of parts) {
    const call = part["functionCall"];
    if (!isObject(call)) continue;
    const id = typeof call["id"] === "string" ? call["id"] : `ap_call_${calls.length + 1}`;
    calls.push({ id, name: ensureString(call["name"], "answer functionCall.name"), args: isObject(call["args"]) ? call["args"] : {} });
  }
  return calls;
}

function usageOf(response: Record<string, unknown>): { readonly prompt: number; readonly completion: number; readonly total: number } {
  const usage = response["usageMetadata"];
  const metadata = isObject(usage) ? usage : {};
  const count = (value: unknown): number => (typeof value === "number" ? value : 0);
  const prompt = count(metadata["promptTokenCount"]);
  const completion = count(metadata["candidatesTokenCount"]);
  const total = typeof metadata["totalTokenCount"] === "number" ? metadata["totalTokenCount"] : prompt + completion;
  return { prompt, completion, total };
}

/**
 * Answer direction: the measured Gemini answer becomes the caller's own answer object. Only the three translated
 * caller formats reach here: a Gemini caller's format is already the answer's and the provider returns the merged
 * response unchanged (never through this function).
 */
export function translateAnswer(format: Exclude<CallerFormat, "gemini">, source: AnswerSource): Record<string, unknown> {
  const candidate = candidateOf(source.response);
  const parts = partsOf(candidate);
  const text = parts
    .map((part) => (typeof part["text"] === "string" && part["thought"] !== true ? part["text"] : ""))
    .join("");
  const calls = callsOf(parts);
  const finish = candidate?.["finishReason"];
  const truncated = finish === "MAX_TOKENS";
  const usage = usageOf(source.response);

  if (format === "anthropic-messages") {
    const content: Record<string, unknown>[] = [];
    if (text.length > 0) content.push({ type: "text", text });
    for (const call of calls) content.push({ type: "tool_use", id: call.id, name: call.name, input: call.args });
    return {
      id: source.id,
      type: "message",
      role: "assistant",
      model: source.model,
      content,
      stop_reason: calls.length > 0 ? "tool_use" : truncated ? "max_tokens" : "end_turn",
      stop_sequence: null,
      usage: { input_tokens: usage.prompt, output_tokens: usage.completion },
    };
  }

  if (format === "openai-chat") {
    const message: Record<string, unknown> = { role: "assistant", content: text.length > 0 ? text : null };
    if (calls.length > 0) {
      message["tool_calls"] = calls.map((call) => ({ id: call.id, type: "function", function: { name: call.name, arguments: JSON.stringify(call.args) } }));
    }
    return {
      id: source.id,
      object: "chat.completion",
      created: source.createdAt,
      model: source.model,
      choices: [{ index: 0, message, finish_reason: calls.length > 0 ? "tool_calls" : truncated ? "length" : "stop" }],
      usage: { prompt_tokens: usage.prompt, completion_tokens: usage.completion, total_tokens: usage.total },
    };
  }

  const output: Record<string, unknown>[] = [];
  if (text.length > 0) output.push({ type: "message", role: "assistant", content: [{ type: "output_text", text }] });
  for (const call of calls) output.push({ type: "function_call", id: call.id, call_id: call.id, name: call.name, arguments: JSON.stringify(call.args) });
  return {
    id: source.id,
    object: "response",
    created_at: source.createdAt,
    model: source.model,
    status: truncated ? "incomplete" : "completed",
    output,
    usage: { input_tokens: usage.prompt, output_tokens: usage.completion, total_tokens: usage.total },
  };
}
