// E2E: the relay-agy picker + translated-turn journey through the real composition root (apps/proxy/src/main/cli.ts)
// and the hermetic replay server. Binds docs/design/2026-12-13-19-51-relay-agy-e2e.md, its negative companion, and the
// negatives, abuse, resilience and resilience-cases records. Every case runs against a real daemon process; the
// upstream request is asserted from the replay server's own record.
import { afterAll, afterEach, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { createConnection } from "node:net";
import { removeTemporary } from "@accounts-proxy/test-support/temporary.ts";
import {
  makeHome,
  runProxy,
  startDaemon,
  startFetchesEnded,
  startSignedInDaemon,
  usageOf,
  type Daemon,
  type Home,
  type SignedInDaemon,
} from "@accounts-proxy/test-support/e2e/proxy-process.ts";
import { brokenStream, envelopeStream, jsonResponse, ReplayUpstreams, stalledStream } from "@accounts-proxy/test-support/e2e/upstreams.ts";

// scripts/gate/run-tests.ts E2E_TEST_TIMEOUT_MS (the package does not declare @accounts-proxy/scripts).
setDefaultTimeout(120_000);

// Row coverage map (docs/design/2026-12-13-19-51-relay-agy-{negatives,abuse,resilience,resilience-cases}.md):
//   negatives: positive control → "a Gemini turn is answered…"; invalid input → "a malformed body…"; untranslatable
//   → "an untranslatable Messages field…"; lossy → "lossy keeps the turn…"; missing access → "an unknown model…";
//   unsigned account → signed-out describe; disabled → "relay-agy disabled mid-run…"; upstream 429 → "an upstream 429…";
//   timeout → "a slow upstream…"; cancellation → "cancellation ends the turn…".
//   abuse: owner turn → journey; Messages-only field → untranslatable; forged functionResponse → "a forged
//   functionResponse…"; oversized → "an oversized turn…"; missing/invalid token → "a missing or invalid token…";
//   signed-out → signed-out describe; byte-identical replay → "a byte-identical replay…".
//   resilience: 429, timeout, malformed response, signed-out, disabled, model-fetch failure (saved-list describe) and
//   restart → their cases below. Inapplicable here, with reasons: schema drift (the contracts record's conformance
//   suite in the component tier owns the fixture diff, and no replay-seam fault makes a mapping diverge silently, so
//   an e2e drill would assert nothing real); failed compensation (the provider stages nothing durable — the signature
//   store is a cache — so there is nothing to reconcile); worker growth (one request is one turn; the timeout case
//   proves a retry makes no second answer); stale/duplicate delivery (the replay case proves two turns, one census
//   each); total upstream outage (the same 502 path as the connection-reset case below; the replay server cannot be
//   taken down per-request without stopping every parallel suite's upstream).
const GENERATE = "/v1internal:streamGenerateContent";
const MODELS = "/v1internal:fetchAvailableModels";
const upstreams = new ReplayUpstreams().start();

/** The relay provider plus the shared Google account's own provider and a second subscription provider (control). */
const RELAY_YAML = [
  "providers:",
  "  claude: {enabled: true, acknowledgeTermsRisk: true}",
  "  antigravity: {enabled: true, acknowledgeTermsRisk: true}",
  "  relay-agy: {enabled: true, acknowledgeTermsRisk: true}",
  "",
].join("\n");

let main: SignedInDaemon;
let timeoutDaemon: Daemon | undefined;
const ownedHomes: Home[] = [];

beforeAll(async () => {
  main = await startSignedInDaemon(upstreams.seamEnv(), RELAY_YAML);
});

afterAll(async () => {
  await main?.daemon.stop();
  await timeoutDaemon?.stop();
  upstreams.stop();
});

afterEach(() => upstreams.reset());

// ---------------------------------------------------------------- helpers

type Sent = { readonly model: string; readonly request: Record<string, unknown> };

/** The last cloudcode-pa envelope the daemon sent, in the public shape (outer envelope removed mostly). */
function sent(): Sent {
  const body = JSON.parse(upstreams.find(GENERATE).at(-1)!.body) as { model: string; request: Record<string, unknown> };
  return { model: body.model, request: body.request };
}

const called = () => upstreams.find(GENERATE).length;

/** One Gemini answer object (the public GenerateContentResponse a stream frame carries). */
function geminiAnswer(parts: Record<string, unknown>[], extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }], ...extra };
}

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

async function waitForUsage(home: Home, kinds: readonly string[], timeoutMs = 5_000): Promise<Record<string, unknown>[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const records = usageOf(home);
    const seen = new Set(records.map((r) => r["kind"]));
    if (kinds.every((kind) => seen.has(kind))) return records;
    if (Date.now() >= deadline) return records;
    await Bun.sleep(25);
  }
}

/** A raw HTTP request with a declared content length (the oversized-body boundary). */
function rawRequest(port: number, head: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: "127.0.0.1", port }, () => socket.write(head));
    let text = "";
    socket.on("data", (chunk) => (text += chunk.toString("utf8")));
    socket.on("end", () => resolve(text));
    socket.on("error", reject);
    setTimeout(() => {
      socket.destroy();
      resolve(text);
    }, 3_000);
  });
}

const listingOf = async (): Promise<{ provider: string; source: string; models: { model: string }[] }[]> => {
  const res = await fetch(`${main.daemon.url}/proxy/v1/models?provider=relay-agy`, { headers: { authorization: `Bearer ${main.token}` } });
  const body = (await res.json()) as { catalogs: { provider: string; source: string; models: { model: string }[] }[] };
  return body.catalogs;
};

// ---------------------------------------------------------------- journeys

describe("journey: picker and translated turn", () => {
  test("picker (opencode): one ap-relay-agy provider per catalog model, named AP · relay-agy [feature=relay-agy-chat-turn use-case=uc-gemini-turn tier=e2e polarity=positive]", async () => {
    const catalog = (await listingOf())[0]!;
    expect(catalog.models.length).toBeGreaterThan(0);
    const res = await fetch(`${main.daemon.url}/opencode/config.json`, { headers: { authorization: `Bearer ${main.token}` } });
    const config = (await res.json()) as { providers: Record<string, { name: string; models: Record<string, { modelID: string; variants: unknown[] }> }> };
    const relay = config.providers["ap-relay-agy"]!;
    expect(relay.name).toBe("AP · relay-agy");
    expect(Object.keys(relay.models).sort()).toEqual(catalog.models.map((m) => m.model).sort());
    expect(Object.values(relay.models).every((model) => model.variants.length === 0)).toBe(true);
  });

  test("picker (pi): one ap-relay-agy model per catalog model, each with its own api and baseUrl", async () => {
    const catalog = (await listingOf())[0]!;
    const res = await fetch(`${main.daemon.url}/pi/models.json`, { headers: { authorization: `Bearer ${main.token}` } });
    const config = (await res.json()) as { providers: Record<string, { name: string; models: { id: string; api?: string; baseUrl?: string }[] }> };
    const relay = config.providers["ap-relay-agy"]!;
    expect(relay.name).toBe("AP · relay-agy");
    expect(relay.models.map((m) => m.id).sort()).toEqual(catalog.models.map((m) => `relay-agy/${m.model}`).sort());
    expect(relay.models.every((m) => typeof m.api === "string" && typeof m.baseUrl === "string")).toBe(true);
  });

  test("a Gemini turn is answered and the upstream request is the ported envelope (law 5/7/14 shape)", async () => {
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "Hello, world!" }])));
    const answer = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(answer.status).toBe(200);
    expect((answer.body["candidates"] as { content: { parts: { text: string }[] } }[])[0]!.content.parts).toEqual([{ text: "Hello, world!" }]);
    const request = sent();
    expect(request.model).toBe("gemini-3.6-flash-low");
    expect(request.request["contents"]).toEqual([{ role: "user", parts: [{ text: "hi" }] }]);
    const labels = request.request["labels"] as Record<string, string>;
    expect(Object.keys(labels)).toEqual(["last_step_index", "model_enum", "trajectory_id", "used_claude", "used_claude_conservative", "used_non_gemini_model"]);
    expect(typeof request.request["sessionId"]).toBe("string");
    // The four exchange records of one turn (plan 2026-10-27 L1–L3), waited for on disk.
    const records = await waitForUsage(main.home, ["client-request", "client-response", "upstream-request", "upstream-response"]);
    // The home also holds the sign-in records (browser-open, login-callback) written by the logins in beforeAll.
    const kinds = new Set(records.map((r) => r["kind"]));
    for (const kind of ["client-request", "client-response", "upstream-request", "upstream-response"]) expect(kinds).toContain(kind);
  });

  test("the same conversation over Messages and over Gemini carries the same text and tool calls [feature=relay-agy-chat-turn use-case=uc-format-parity tier=e2e polarity=positive]", async () => {
    const parts = [{ text: "It is 13:00." }, { functionCall: { id: "call_1", name: "get_time", args: { zone: "UTC" } }, thoughtSignature: "sig-1" }];
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer(parts)), () => envelopeStream(geminiAnswer(parts)));
    const messages = await dialect("anthropic", "/v1/messages", {
      model: "relay-agy/gemini-3.6-flash-low",
      max_tokens: 64,
      messages: [{ role: "user", content: "what time is it?" }],
      tools: [{ name: "get_time", description: "time", input_schema: { type: "object", properties: { zone: { type: "string" } } } }],
    });
    expect(messages.status).toBe(200);
    const content = messages.body["content"] as { type: string; text?: string; name?: string; input?: unknown }[];
    const messageText = content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const messageCalls = content.filter((b) => b.type === "tool_use").map((b) => ({ name: b.name, input: b.input }));
    const native = await gemini("gemini-3.6-flash-low", {
      contents: [{ role: "user", parts: [{ text: "what time is it?" }] }],
      tools: [{ functionDeclarations: [{ name: "get_time", description: "time", parameters: { type: "object", properties: { zone: { type: "string" } } } }] }],
    });
    expect(native.status).toBe(200);
    const nativeParts = (native.body["candidates"] as { content: { parts: Record<string, unknown>[] } }[])[0]!.content.parts;
    expect(messageText).toBe(nativeParts.map((p) => (typeof p["text"] === "string" ? p["text"] : "")).join(""));
    expect(messageCalls).toEqual([{ name: "get_time", input: { zone: "UTC" } }]);
    expect((messages.body["stop_reason"] as string)).toBe("tool_use");
  });

  test("Chat and Responses callers get their own answer shapes from the same measured answer", async () => {
    const parts = [{ text: "Hello!" }, { functionCall: { id: "call_1", name: "get_time", args: {} }, thoughtSignature: "s" }];
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer(parts)), () => envelopeStream(geminiAnswer(parts)));
    const chat = await dialect("openai", "/v1/chat/completions", { model: "relay-agy/gemini-3.6-flash-low", messages: [{ role: "user", content: "hi" }] });
    expect([chat.status, (chat.body["choices"] as { message: { content: string } }[])[0]!.message.content]).toEqual([200, "Hello!"]);
    expect((chat.body["choices"] as { finish_reason: string }[])[0]!.finish_reason).toBe("tool_calls");
    const responses = await dialect("openai", "/v1/responses", { model: "relay-agy/gemini-3.6-flash-low", input: "hi" });
    expect(responses.status).toBe(200);
    expect((responses.body["output"] as { type: string }[]).map((o) => o.type)).toEqual(["message", "function_call"]);
  });

  test("a streaming Gemini caller gets SSE frames of the translated answer", async () => {
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "a" }]), geminiAnswer([{ text: "b" }], { usageMetadata: { totalTokenCount: 3 } })));
    const answer = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] }, { stream: true, query: "?alt=sse" });
    expect(answer.status).toBe(200);
    expect(answer.headers.get("content-type")).toContain("text/event-stream");
    expect(answer.text).toContain(`data: ${JSON.stringify(geminiAnswer([{ text: "a" }]))}`);
    expect(answer.text).toContain(`data: ${JSON.stringify(geminiAnswer([{ text: "b" }], { usageMetadata: { totalTokenCount: 3 } }))}`);
  });
});

// ---------------------------------------------------------------- negatives record

describe("negatives: malformed, untranslatable, access, quota, timeout, cancellation", () => {
  test("a malformed body is a 400 and a corrected turn succeeds, with no upstream call for the malformed one [feature=relay-agy-chat-turn use-case=uc-gemini-turn tier=e2e polarity=negative]", async () => {
    const before = called();
    const malformed = await gemini("gemini-3.6-flash-low", "{oops");
    expect([malformed.status, (malformed.body["error"] as { status: string }).status]).toEqual([400, "INVALID_ARGUMENT"]);
    expect(errorMessage(malformed)).toContain("not valid JSON");
    expect(called()).toBe(before);
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "ok" }])));
    expect((await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] })).status).toBe(200);
    expect(called()).toBe(before + 1);
  });

  test("an untranslatable Messages field is 400 unsupported_feature naming it, zero upstream calls; x-proxy-lossy drops and reports it [feature=relay-agy-chat-turn use-case=uc-untranslatable-refusal tier=e2e polarity=negative]", async () => {
    const body = { model: "relay-agy/gemini-3.6-flash-low", max_tokens: 16, metadata: { user_id: "u" }, messages: [{ role: "user", content: "hi" }] };
    const before = called();
    const strict = await dialect("anthropic", "/v1/messages", body);
    expect([strict.status, (strict.body["error"] as { type: string }).type]).toEqual([400, "invalid_request_error"]);
    expect(errorMessage(strict)).toContain("metadata");
    expect(called()).toBe(before);
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "ok" }])));
    const lossy = await fetch(`${main.daemon.url}/anthropic/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": main.token, "content-type": "application/json", "x-proxy-lossy": "1" },
      body: JSON.stringify(body),
    });
    expect(lossy.status).toBe(200);
    expect(lossy.headers.get("x-proxy-dropped")).toContain("metadata");
  });

  test("lossy keeps the turn and reports exactly the dropped set [feature=relay-agy-chat-turn use-case=uc-untranslatable-refusal tier=e2e polarity=positive]", async () => {
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "ok" }])));
    const answer = await fetch(`${main.daemon.url}/openai/v1/chat/completions`, {
      method: "POST",
      headers: { "x-api-key": main.token, "content-type": "application/json", "x-proxy-lossy": "1" },
      body: JSON.stringify({ model: "relay-agy/gemini-3.6-flash-low", messages: [{ role: "user", content: "hi" }], logprobs: true, store: true }),
    });
    expect(answer.status).toBe(200);
    expect(answer.headers.get("x-proxy-dropped")?.split(",").sort()).toEqual(["logprobs", "store"]);
  });

  test("a route outside its format's own is refused before any upstream call [feature=relay-agy-chat-turn use-case=uc-format-parity tier=e2e polarity=negative]", async () => {
    const before = called();
    const chatOnResponses = await dialect("openai", "/v1/responses", { model: "relay-agy/gemini-3.6-flash-low", messages: [{ role: "user", content: "hi" }] });
    expect(chatOnResponses.status).toBe(400);
    expect(errorMessage(chatOnResponses)).toContain("input must be a string or an array of items");
    const count = await dialect("anthropic", "/v1/messages/count_tokens", { model: "relay-agy/gemini-3.6-flash-low", messages: [{ role: "user", content: "hi" }] });
    expect([count.status, errorMessage(count)]).toEqual([400, "relay-agy (the ported upstream has no token-count endpoint) cannot carry: count_tokens"]);
    expect(called()).toBe(before);
  });

  test("an unknown model is 404 and a missing proxy token is 401 before any provider code", async () => {
    const before = called();
    const unknown = await gemini("no-such-model", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect([unknown.status, (unknown.body["error"] as { status: string }).status]).toEqual([404, "NOT_FOUND"]);
    const denied = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] }, { token: "" });
    expect(denied.status).toBe(401);
    expect(denied.text).not.toContain(main.token);
    expect(called()).toBe(before);
  });

  test("an upstream 429 reaches the caller with retry-after, no rotation; the retry after the window answers once", async () => {
    upstreams.script(
      GENERATE,
      () => jsonResponse({ error: { code: 429, message: "quota", status: "RESOURCE_EXHAUSTED" } }, 429, { "retry-after": "30" }),
      () => envelopeStream(geminiAnswer([{ text: "after" }])),
    );
    const before = called();
    const limited = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect([limited.status, limited.headers.get("retry-after"), (limited.body["error"] as { status: string }).status]).toEqual([429, "30", "RESOURCE_EXHAUSTED"]);
    expect(called()).toBe(before + 1);
    const retried = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(retried.status).toBe(200);
    expect(called()).toBe(before + 2);
  });

  test("an upstream 401 rotates the token once and answers (before anything reached the caller)", async () => {
    upstreams.script(GENERATE, () => jsonResponse({ error: { code: 401, message: "expired", status: "UNAUTHENTICATED" } }, 401), () => envelopeStream(geminiAnswer([{ text: "rotated" }])));
    const tokensBefore = upstreams.find("/token").length;
    const answer = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(answer.status).toBe(200);
    expect((answer.body["candidates"] as { content: { parts: { text: string }[] } }[])[0]!.content.parts).toEqual([{ text: "rotated" }]);
    expect(upstreams.find("/token").length).toBe(tokensBefore + 1);
  });

  test("the geo gate retries twice and then surfaces the upstream error; a later turn answers once", async () => {
    const gate = () => jsonResponse({ error: { code: 400, message: "User location is not supported", status: "FAILED_PRECONDITION" } }, 400);
    upstreams.script(GENERATE, gate, gate, gate, () => envelopeStream(geminiAnswer([{ text: "late" }])));
    const answer = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(answer.status).toBe(400);
    expect(called()).toBeGreaterThanOrEqual(3);
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "ok" }])));
    expect((await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] })).status).toBe(200);
  });

  test("a corrupt upstream body is a controlled 502, zero fabricated bytes; the next turn succeeds", async () => {
    upstreams.script(GENERATE, () => jsonResponse("not json", 200), () => envelopeStream(geminiAnswer([{ text: "valid" }])));
    const corrupt = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(corrupt.status).toBe(502);
    expect(errorMessage(corrupt)).toContain("malformed JSON");
    expect(corrupt.text).not.toContain("candidates");
    const valid = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect([valid.status, (valid.body["candidates"] as { content: { parts: { text: string }[] } }[])[0]!.content.parts]).toEqual([200, [{ text: "valid" }]]);
  });

  test("a reply lost after the first byte is a 502 with exactly one upstream attempt; the retry answers once", async () => {
    const first = `data: ${JSON.stringify({ response: geminiAnswer([{ text: "partial" }]) })}\n\n`;
    upstreams.script(GENERATE, () => brokenStream(first), () => envelopeStream(geminiAnswer([{ text: "whole" }])));
    const before = called();
    const lost = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect(lost.status).toBe(502);
    expect(called()).toBe(before + 1);
    const retried = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    expect([retried.status, (retried.body["candidates"] as { content: { parts: { text: string }[] } }[])[0]!.content.parts]).toEqual([200, [{ text: "whole" }]]);
    expect(called()).toBe(before + 2);
  });
});

// ---------------------------------------------------------------- signed-out, disabled, self-hosted faults

describe("negative companion: no usable Google account", () => {
  let signedOut: SignedInDaemon;

  beforeAll(async () => {
    // Claude signed in (the unaffected control), relay-agy enabled with no Google account at all.
    const yaml = [
      "providers:",
      "  claude: {enabled: true, acknowledgeTermsRisk: true}",
      "  relay-agy: {enabled: true, acknowledgeTermsRisk: true}",
      "",
    ].join("\n");
    const home = await makeHome(yaml);
    ownedHomes.push(home);
    // startSignedInDaemon signs in antigravity too, so only claude is signed in here by hand.
    const login = await runProxy(home, ["login", "claude", "--timeout-seconds", "30"], upstreams.seamEnv());
    expect(login.code).toBe(0);
    const token = (await runProxy(home, ["token"], upstreams.seamEnv())).stdout.trim();
    signedOut = { home, token, daemon: await startDaemon(home, { ...upstreams.seamEnv() }) };
  });

  afterAll(async () => {
    await signedOut?.daemon.stop();
    if (signedOut !== undefined) removeTemporary(signedOut.home.dir);
  });

  test("every turn is a 503 naming the sign-in fix, zero upstream calls, and claude answers normally [feature=relay-agy-chat-turn use-case=uc-no-account tier=e2e polarity=negative]", async () => {
    const before = called();
    const turn = await fetch(`${signedOut.daemon.url}/gemini/v1beta/models/${encodeURIComponent("relay-agy/gemini-3.6-flash-low")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": signedOut.token, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
    });
    const body = (await turn.json()) as { error: { message: string; status: string } };
    expect(turn.status).toBe(503);
    // The catalog raises ProviderAuthRequiredError (naming the Antigravity sign-in); the provider answers its 503
    // provider_disabled with that detail, so the message names `accounts-proxy login antigravity` and never the
    // enable flag (the account is enabled, only its sign-in is missing).
    expect(body.error.message).toContain("accounts-proxy login antigravity");
    expect(body.error.message).not.toContain("acknowledgeTermsRisk");
    expect(called()).toBe(before);
    expect(body.error.message).not.toContain("@");
    const control = await fetch(`${signedOut.daemon.url}/anthropic/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": signedOut.token, "content-type": "application/json" },
      body: JSON.stringify({ model: "claude/haiku", max_tokens: 16, messages: [{ role: "user", content: "hi" }] }),
    });
    expect(control.status).toBe(200);
  });

  test("the picker omits an enabled provider whose account is unusable, and keeps the others", async () => {
    const res = await fetch(`${signedOut.daemon.url}/opencode/config.json`, { headers: { authorization: `Bearer ${signedOut.token}` } });
    const config = (await res.json()) as { providers: Record<string, unknown> };
    // Record row: entry points list an enabled provider; one whose account is unusable is omitted by the codecs
    // (list-models-service.ts reports it `unavailable`), and its turns answer 503.
    expect(config.providers["ap-relay-agy"]).toBeUndefined();
    expect(config.providers["ap-claude"]).toBeDefined();
  });

  test("a signed-in turn answers; the same account carries relay-agy [feature=relay-agy-chat-turn use-case=uc-no-account tier=e2e polarity=positive]", async () => {
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "signed in" }])));
    expect((await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] })).status).toBe(200);
  });
});

describe("disabled provider: 503 ProviderDisabledError, other providers unaffected", () => {
  let disabled: SignedInDaemon;

  beforeAll(async () => {
    const yaml = [
      "providers:",
      "  claude: {enabled: true, acknowledgeTermsRisk: true}",
      "  antigravity: {enabled: true, acknowledgeTermsRisk: true}",
      "",
    ].join("\n");
    const home = await makeHome(yaml);
    ownedHomes.push(home);
    for (const provider of ["antigravity", "claude"]) expect((await runProxy(home, ["login", provider, "--timeout-seconds", "30"], upstreams.seamEnv())).code).toBe(0);
    const token = (await runProxy(home, ["token"], upstreams.seamEnv())).stdout.trim();
    disabled = { home, token, daemon: await startDaemon(home, { ...upstreams.seamEnv() }) };
  });

  afterAll(async () => {
    await disabled?.daemon.stop();
    if (disabled !== undefined) removeTemporary(disabled.home.dir);
  });

  test("relay-agy disabled mid-run: its turns 503 and antigravity answers normally", async () => {
    const turn = await fetch(`${disabled.daemon.url}/gemini/v1beta/models/${encodeURIComponent("relay-agy/gemini-3.6-flash-low")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": disabled.token, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
    });
    const body = (await turn.json()) as { error: { message: string } };
    expect(turn.status).toBe(503);
    expect(body.error.message).toContain("relay-agy is disabled");
    const control = await fetch(`${disabled.daemon.url}/gemini/v1beta/models/${encodeURIComponent("antigravity/gemini-3.6-flash-low")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": disabled.token, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
    });
    expect(control.status).toBe(200);
  });
});

describe("timeout, cancellation and restart drills", () => {
  let home: Home;
  let token: string;
  let daemon: Daemon;

  beforeAll(async () => {
    const signed = await startSignedInDaemon(upstreams.seamEnv(), RELAY_YAML, (h) => ownedHomes.push(h));
    home = signed.home;
    token = signed.token;
    await signed.daemon.stop();
    daemon = await startDaemon(home, { ...upstreams.seamEnv(), ACCOUNTS_PROXY_TEST_UPSTREAM_IDLE_MS: "300" });
    timeoutDaemon = daemon;
  });

  afterAll(async () => {
    await daemon?.stop();
    if (home !== undefined) removeTemporary(home.dir);
  });

  const turn = () =>
    fetch(`${daemon.url}/gemini/v1beta/models/${encodeURIComponent("relay-agy/gemini-3.6-flash-low")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": token, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
    });

  test("a slow upstream ends the turn within the idle budget (504), no duplicate answer; the retry answers exactly once", async () => {
    upstreams.script(GENERATE, () => stalledStream("", () => undefined), () => envelopeStream(geminiAnswer([{ text: "retry" }])));
    const slow = await turn();
    expect(slow.status).toBe(504);
    const body = (await slow.json()) as { error: { message: string } };
    expect(body.error.message).toContain("sent nothing for 300 ms");
    const retried = await turn();
    expect(retried.status).toBe(200);
    expect((await retried.json()) as unknown).toMatchObject({ candidates: [{ content: { parts: [{ text: "retry" }] } }] });
  }, 120_000);

  test("cancellation ends the turn with no later success; a fresh turn succeeds", async () => {
    let cancelled = false;
    upstreams.script(GENERATE, () => stalledStream("", () => (cancelled = true)), () => envelopeStream(geminiAnswer([{ text: "fresh" }])));
    const controller = new AbortController();
    const pending = fetch(`${daemon.url}/gemini/v1beta/models/${encodeURIComponent("relay-agy/gemini-3.6-flash-low")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": token, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
      signal: controller.signal,
    });
    await Bun.sleep(100);
    controller.abort();
    // The client sees its own abort; the daemon observes the cancel and ends the upstream call.
    await pending.catch(() => undefined);
    const deadline = Date.now() + 3_000;
    while (!cancelled && Date.now() < deadline) await Bun.sleep(25);
    expect(cancelled).toBe(true);
    const fresh = await turn();
    expect([fresh.status, ((await fresh.json()) as { candidates: { content: { parts: { text: string }[] } }[] }).candidates[0]!.content.parts]).toEqual([200, [{ text: "fresh" }]]);
  });

  test("a restart during a turn leaves nothing staged; the fresh daemon answers the next turn", async () => {
    upstreams.script(GENERATE, () => stalledStream("", () => undefined));
    const controller = new AbortController();
    const pending = fetch(`${daemon.url}/gemini/v1beta/models/${encodeURIComponent("relay-agy/gemini-3.6-flash-low")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": token, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
      signal: controller.signal,
    });
    controller.abort();
    await pending.catch(() => undefined);
    const stopped = await daemon.stop();
    expect(stopped.code).toBe(0);
    timeoutDaemon = undefined;
    upstreams.reset();
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "restarted" }])));
    daemon = await startDaemon(home, { ...upstreams.seamEnv() });
    timeoutDaemon = daemon;
    const restarted = await turn();
    expect(restarted.status).toBe(200);
    expect((await restarted.json()) as unknown).toMatchObject({ candidates: [{ content: { parts: [{ text: "restarted" }] } }] });
  });
});

describe("model-list resilience: a failed fetch keeps the saved list", () => {
  let home: Home;
  let token: string;
  let daemon: Daemon;

  beforeAll(async () => {
    const signed = await startSignedInDaemon(upstreams.seamEnv(), RELAY_YAML);
    home = signed.home;
    ownedHomes.push(home);
    // The first fetch must have completed and stored its list before the daemon is stopped (M1–M6 saved copy).
    await startFetchesEnded(home);
    await signed.daemon.stop();
    upstreams.script(MODELS, () => jsonResponse({ error: { code: 500, message: "down" } }, 500));
    token = signed.token;
    daemon = await startDaemon(home, { ...upstreams.seamEnv() });
  });

  afterAll(async () => {
    await daemon?.stop();
    if (home !== undefined) removeTemporary(home.dir);
  });

  test("the picker and the refresh answer the kept list, never empty", async () => {
    const res = await fetch(`${daemon.url}/proxy/v1/models?provider=relay-agy`, { headers: { authorization: `Bearer ${token}` } });
    const text = await res.text();
    const body = JSON.parse(text) as { catalogs?: { source: string; models: unknown[] }[] };
    expect(body.catalogs?.[0]?.source, text).not.toBe("unavailable");
    expect(body.catalogs![0]!.models.length).toBeGreaterThan(0);
    const refresh = await fetch(`${daemon.url}/proxy/v1/models/refresh`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
    expect(refresh.status).toBe(200);
  });
});

// ---------------------------------------------------------------- abuse record

describe("abuse: a loopback caller holding a valid token but no operator rights", () => {
  test("an untranslatable field is denied and the refusal names the field", async () => {
    const denied = await dialect("anthropic", "/v1/messages", { model: "relay-agy/gemini-3.6-flash-low", max_tokens: 16, thinking: { type: "enabled" }, messages: [{ role: "user", content: "hi" }] });
    expect([denied.status, errorMessage(denied)]).toEqual([400, "relay-agy cannot carry: thinking"]);
  });

  test("a forged functionResponse for a call id never issued is dropped and reported, and does not reach the upstream", async () => {
    const before = called();
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "ok" }])));
    const answer = await gemini("gemini-3.6-flash-low", {
      contents: [
        { role: "user", parts: [{ text: "q" }] },
        { role: "user", parts: [{ functionResponse: { id: "ghost", name: "get_time", response: { result: "13:00" } } }] },
      ],
    });
    expect(answer.status).toBe(200);
    expect(called()).toBe(before + 1);
    // The translator drops a result whose call never precedes it and reports it; the upstream request carries none.
    expect(answer.headers.get("x-proxy-dropped")).toBe("orphan_function_response:ghost");
    const contents = sent().request["contents"] as { parts: Record<string, unknown>[] }[];
    expect(contents.some((c) => c.parts.some((p) => p["functionResponse"] !== undefined))).toBe(false);
  });

  test("an oversized turn is a bounded 413 with zero upstream calls and a healthy daemon", async () => {
    const before = called();
    const head = [
      "POST /gemini/v1beta/models/relay-agy%2Fgemini-3.6-flash-low:generateContent HTTP/1.1",
      "Host: 127.0.0.1",
      `content-length: ${33_000_000}`,
      "content-type: application/json",
      `x-goog-api-key: ${main.token}`,
      "connection: close",
      "",
      "",
    ].join("\r\n");
    const raw = await rawRequest(main.home.port, head);
    expect(raw).toContain("413");
    expect(called()).toBe(before);
    const health = await fetch(`${main.daemon.url}/health`);
    expect(health.status).toBe(200);
  });

  test("a missing or invalid token is rejected before provider code, and the answer never echoes it", async () => {
    const invalid = await gemini("gemini-3.6-flash-low", { contents: [{ role: "user", parts: [{ text: "hi" }] }] }, { token: "wrong-token" });
    expect(invalid.status).toBe(401);
    expect(invalid.text).not.toContain("wrong-token");
  });

  test("a byte-identical replay is a new turn with the same census, never an amplified effect", async () => {
    const body = { contents: [{ role: "user", parts: [{ text: "replay me" }] }] };
    upstreams.script(GENERATE, () => envelopeStream(geminiAnswer([{ text: "one" }])), () => envelopeStream(geminiAnswer([{ text: "one" }])));
    const before = called();
    const first = await gemini("gemini-3.6-flash-low", body);
    const second = await gemini("gemini-3.6-flash-low", body);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(called()).toBe(before + 2);
    const [a, b] = upstreams.find(GENERATE).slice(-2).map((r) => JSON.parse(r.body) as { request: { labels: Record<string, string>; contents: unknown } });
    expect(a!.request.contents).toEqual(b!.request.contents);
    expect(a!.request.labels["trajectory_id"]).toBe(b!.request.labels["trajectory_id"]);
    expect(a!.request.labels["last_step_index"]).not.toBe(b!.request.labels["last_step_index"]);
  });
});

// ---------------------------------------------------------------- resilience-cases record

describe("resilience drills: first-fetch failure", () => {
  test("a first fetch with no saved copy reports the provider unavailable (no built-in list), and a restart restores it", async () => {
    const home = await makeHome(RELAY_YAML);
    ownedHomes.push(home);
    for (const provider of ["antigravity", "claude"]) expect((await runProxy(home, ["login", provider, "--timeout-seconds", "30"], upstreams.seamEnv())).code).toBe(0);
    const token = (await runProxy(home, ["token"], upstreams.seamEnv())).stdout.trim();
    // Antigravity and relay-agy both fetch the same path at start-up; every queued answer is a failure so neither list
    // can come from the source (relay-agy has no built-in list).
    const failure = () => jsonResponse({ error: { code: 500, message: "down" } }, 500);
    upstreams.script(MODELS, failure, failure, failure, failure, failure, failure, failure);
    let daemon = await startDaemon(home, { ...upstreams.seamEnv() });
    const failed = await fetch(`${daemon.url}/proxy/v1/models?provider=relay-agy`, { headers: { authorization: `Bearer ${token}` } });
    expect(failed.status).toBe(500);
    await daemon.stop();
    upstreams.reset();
    daemon = await startDaemon(home, { ...upstreams.seamEnv() });
    const up = await fetch(`${daemon.url}/proxy/v1/models?provider=relay-agy`, { headers: { authorization: `Bearer ${token}` } });
    expect(up.status).toBe(200);
    expect(((await up.json()) as { catalogs: { models: unknown[] }[] }).catalogs[0]!.models.length).toBeGreaterThan(0);
    await daemon.stop();
    removeTemporary(home.dir);
  });
});
