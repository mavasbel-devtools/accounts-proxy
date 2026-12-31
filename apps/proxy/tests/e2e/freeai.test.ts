// FreeAI end-to-end draft (design 2026-12-30-14-31-freeai-provider-tier-tests.md): black-box through the real proxy
// process, the replay upstreams and literal FreeAI fixtures drawn from the committed public capture. No live key.
import { afterAll, afterEach, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { E2E_TEST_TIMEOUT_MS } from "@accounts-proxy/scripts/gate/run-tests.ts";
import { removeTemporary } from "@accounts-proxy/test-support/temporary.ts";
import { loggedEventually, makeHome, readPool, runProxy, startDaemon, startFetchesEnded, writePool, type Daemon, type Home } from "@accounts-proxy/test-support/e2e/proxy-process.ts";
import { ReplayUpstreams } from "@accounts-proxy/test-support/e2e/upstreams.ts";

setDefaultTimeout(E2E_TEST_TIMEOUT_MS);
const upstreams = new ReplayUpstreams();
beforeAll(() => void upstreams.start());
afterAll(() => upstreams.stop());

let home: Home | undefined;
let daemon: Daemon | undefined;
const resetUpstreams = (): void => {
  upstreams.reset();
  upstreams.requests.length = 0;
};
afterEach(async () => {
  if (daemon !== undefined) await daemon.stop();
  daemon = undefined;
  resetUpstreams();
  if (home !== undefined) removeTemporary(home.dir);
  home = undefined;
});

const KEY = "freeai-test-key";
/** sha256("freeai-test-key") hex = 70ae5673335cd10bbb2a1fae2ce8520a6fae7f6a5c612384c764f497487abab8; key-<first 8>. */
const ACCOUNT_ID = "key-70ae5673";
const FREEAI = "providers:\n  freeai: {enabled: true}\n";
const MODEL = "freeai/auto/coding:free";
const UPSTREAM_MODELS = "/api/v1/models";
const UPSTREAM_CHAT = "/api/v1/chat/completions";

const LIVE_MODELS_JSON = JSON.stringify({
  object: "list",
  data: [
    {
      id: "auto/coding:free",
      object: "model",
      created: 1700000000,
      owned_by: "freeai",
      name: "Auto Coding",
      description: "Code, tests and debugging",
      free: true,
      context_length: 128000,
      max_output_tokens: 16000,
      capabilities: { tool_calling: true, reasoning: false, vision: true, streaming: true, structured_output: true },
    },
    { id: "paid/model", object: "model", created: 1700000000, owned_by: "vendor", name: "Paid", description: "Not free", free: false, context_length: 200000 },
  ],
});
const BUILTIN_IDS = ["freeai/auto/coding:free", "freeai/auto/chat:free", "freeai/auto/reasoning:free"];
const CHAT_ANSWER = JSON.stringify({
  id: "chatcmpl-freeai-1",
  object: "chat.completion",
  created: 1700000000,
  model: "auto/coding:free",
  choices: [{ index: 0, message: { role: "assistant", content: "pong" }, finish_reason: "stop" }],
  usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 },
});
const STREAM_BODY = [
  'data: {"id":"chatcmpl-1","object":"chat.completion.chunk","model":"auto/coding:free","choices":[{"index":0,"delta":{"content":"po"},"finish_reason":null}]}\n\n',
  'data: {"id":"chatcmpl-1","object":"chat.completion.chunk","model":"auto/coding:free","choices":[{"index":0,"delta":{"content":"ng"},"finish_reason":"stop"}]}\n\n',
  'data: {"error":{"code":"upstream_error","message":"late failure","request_id":"req-freeai-late"}}\n\n',
  "data: [DONE]\n\n",
].join("");

const modelsOk = () => new Response(LIVE_MODELS_JSON, { status: 200, headers: { "content-type": "application/json" } });
const run = (argv: string[], input?: string, env: Record<string, string> = {}) => runProxy(home!, argv, { ...upstreams.seamEnv(), ...env }, input === undefined ? undefined : async () => input);
const post = (url: string, headers: Record<string, string>, body: unknown) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
function seedKey(): void {
  writePool(home!, "freeai", { accounts: [{ provider: "freeai", id: ACCOUNT_ID, label: ACCOUNT_ID, data: { apiKey: KEY } }], activeId: ACCOUNT_ID });
}
async function serve(): Promise<{ url: string; token: string }> {
  const token = (await run(["token"])).stdout.trim();
  daemon = await startDaemon(home!, upstreams.seamEnv());
  return { url: daemon.url, token };
}
const pool = () => readPool(home!, "freeai") as unknown as { activeId: string; accounts: { id: string; label?: string; provider?: string; data: { apiKey: string } }[] } | undefined;

describe("login freeai (S-FREEAI-LOGIN)", () => {
  test("S-FREEAI-LOGIN-POS: hidden key prompt checks GET /models and stores one freeai account", async () => {
    home = await makeHome(FREEAI);
    upstreams.script(UPSTREAM_MODELS, modelsOk, modelsOk);
    const login = await run(["login", "freeai"], `${KEY}\n`);
    expect([login.code, login.stderr]).toEqual([0, ""]);
    expect(login.stdout).toBe(`FreeAI API key (freeai.com/settings/api): \nsigned in to freeai as ${ACCOUNT_ID} (active account)\n`);
    expect(login.stdout).not.toContain(KEY);
    const sent = upstreams.find(UPSTREAM_MODELS);
    expect(sent).toHaveLength(1);
    expect([sent[0]!.method, sent[0]!.path, sent[0]!.headers["authorization"], sent[0]!.headers["accept"]]).toEqual(["GET", UPSTREAM_MODELS, `Bearer ${KEY}`, "application/json"]);
    expect(pool()).toMatchObject({ activeId: ACCOUNT_ID, accounts: [{ id: ACCOUNT_ID, label: ACCOUNT_ID, data: { apiKey: KEY }, provider: "freeai" }] });
    const help = await run(["help", "login"]);
    expect([help.code, help.stderr]).toEqual([0, ""]);
    expect(help.stdout).toContain("typed at a hidden prompt (cheaper-inference, freeai)");
    expect(help.stdout).toContain("bun run proxy login freeai");
    const flagHelp = await run(["login", "freeai", "--help"]);
    expect([flagHelp.code, flagHelp.stdout, flagHelp.stderr]).toEqual([0, help.stdout, ""]);
    const bogus = await run(["login", "freeai", "--bogus"]);
    expect([bogus.code, bogus.stderr.split("\n")[0]]).toEqual([2, "unknown login option --bogus"]);
    expect(upstreams.find(UPSTREAM_MODELS)).toHaveLength(1);
  });

  test("S-FREEAI-LOGIN-NEG-MISSING, S-FREEAI-LOGIN-NEG-REFUSED: empty, refused (401/403), only-flag and EOF store nothing and never echo the key", async () => {
    home = await makeHome(FREEAI);
    const empty = await run(["login", "freeai"], "\n");
    expect([empty.code, empty.stderr]).toEqual([1, "error: freeai: no API key entered; run `accounts-proxy login freeai`\n"]);
    expect(upstreams.find(UPSTREAM_MODELS)).toHaveLength(0);
    expect(pool()).toBeUndefined();

    for (const status of [401, 403]) {
      upstreams.script(UPSTREAM_MODELS, () => new Response(JSON.stringify({ error: `bad key ${KEY}` }), { status, headers: { "content-type": "application/json" } }));
      const refused = await run(["login", "freeai"], `${KEY}\n`);
      expect([refused.code, refused.stderr]).toEqual([1, `error: freeai: the key was refused: HTTP ${status}; run \`accounts-proxy login freeai\`\n`]);
      expect(refused.stderr).not.toContain(KEY);
      expect(refused.stdout).not.toContain(KEY);
      expect(pool()).toBeUndefined();
    }
    for (const flag of ["--manual", "--new"]) {
      const onlyFlag = await run(["login", "freeai", flag]);
      expect([onlyFlag.code, onlyFlag.stderr]).toEqual([1, "error: freeai signs in with an API key; --manual and --new do not apply\n"]);
    }
    const eof = await run(["login", "freeai"]);
    expect([eof.code, eof.stderr]).toEqual([1, "error: standard input ended before a line was entered\n"]);
  });

  test("S-FREEAI-LOGIN-NEG-HANDEDIT: a hand edit of accounts.json during login is kept (locked read-modify-write)", async () => {
    home = await makeHome(FREEAI);
    upstreams.script(UPSTREAM_MODELS, modelsOk);
    writePool(home, "freeai", { accounts: [{ provider: "freeai", id: "hand-edited", label: "Hand Edited", data: { apiKey: "other" } }], activeId: "hand-edited" });
    const login = await run(["login", "freeai"], `${KEY}\n`, { ACCOUNTS_PROXY_TEST_ACCOUNTS_EDITED: "1" });
    expect([login.code, login.stderr]).toEqual([0, ""]);
    expect(pool()).toEqual({
      activeId: ACCOUNT_ID,
      accounts: [
        { provider: "freeai", id: "hand-edited", label: "Hand Edited", data: { apiKey: "other" } },
        { provider: "freeai", id: ACCOUNT_ID, label: ACCOUNT_ID, data: { apiKey: KEY } },
      ],
    });
  });
});

describe("FreeAI catalogs and client configuration (S-FREEAI-CATALOG, S-FREEAI-CONFIG)", () => {
  test("S-FREEAI-CATALOG-STATIC, S-FREEAI-CONFIG: no key returns the three built-in models with zero /models calls; opencode and pi expose ap-freeai", async () => {
    home = await makeHome(FREEAI);
    const listed = await run(["models", "freeai"]);
    expect([listed.code, listed.stderr]).toEqual([0, ""]);
    expect(listed.stdout).toBe(
      [
        "# freeai: 3 models (built-in list)",
        "freeai/auto/coding:free  auto/coding:free  context 128000",
        "freeai/auto/chat:free  auto/chat:free  context 128000",
        "freeai/auto/reasoning:free  auto/reasoning:free  context 128000",
        "",
      ].join("\n"),
    );
    expect(upstreams.find(UPSTREAM_MODELS)).toHaveLength(0);
    const s = await serve();
    const auth = { authorization: `Bearer ${s.token}` };
    const models = await fetch(`${s.url}/openai/v1/models`, { headers: auth });
    expect([models.status, models.headers.get("x-proxy-models-source")]).toEqual([200, "freeai=static"]);
    expect(((await models.json()) as { data: { id: string }[] }).data.map((m) => m.id)).toEqual(BUILTIN_IDS);
    expect(upstreams.find(UPSTREAM_MODELS)).toHaveLength(0);
    const opencode = (await (await fetch(`${s.url}/opencode/config.json`, { headers: auth })).json()) as {
      providers: Record<string, { name: string; settings: { apiKey: string }; models: Record<string, { modelID: string; package: string; settings: { baseURL: string; provider?: string }; limit?: { context?: number } }> }>;
    };
    const oc = opencode.providers["ap-freeai"]!;
    expect([oc.name, oc.settings.apiKey]).toEqual(["AP · FreeAI", "{env:ACCOUNTS_PROXY_TOKEN}"]);
    const ocModel = Object.values(oc.models).find((m) => m.modelID === MODEL)!;
    expect(ocModel).toMatchObject({ package: "@opencode/ai/providers/openai-compatible", settings: { baseURL: `${s.url}/openai/v1`, provider: "ap-freeai" }, limit: { context: 128000 } });
    expect(Object.values(oc.models).map((m) => m.modelID).sort()).toEqual([...BUILTIN_IDS].sort());
    const pi = (await (await fetch(`${s.url}/pi/models.json`, { headers: auth })).json()) as {
      providers: Record<string, { name: string; apiKey: string; models: { id: string; api: string; baseUrl: string; contextWindow?: number }[] }>;
    };
    const piProvider = pi.providers["ap-freeai"]!;
    expect([piProvider.name, piProvider.apiKey]).toEqual(["AP · FreeAI", "$ACCOUNTS_PROXY_TOKEN"]);
    expect(piProvider.models.map((m) => [m.id, m.api, m.baseUrl, m.contextWindow])).toEqual(
      BUILTIN_IDS.map((id) => [id, "openai-completions", `${s.url}/openai/v1`, 128000]),
    );
  });

  test("S-FREEAI-CONFIG: a disabled provider is omitted from opencode and pi configuration", async () => {
    home = await makeHome("providers:\n  claude: {enabled: true, acknowledgeTermsRisk: true}\n  freeai: {enabled: false}\n");
    const s = await serve();
    const auth = { authorization: `Bearer ${s.token}` };
    const opencode = (await (await fetch(`${s.url}/opencode/config.json`, { headers: auth })).json()) as { providers: Record<string, unknown> };
    const pi = (await (await fetch(`${s.url}/pi/models.json`, { headers: auth })).json()) as { providers: Record<string, unknown> };
    expect(opencode.providers["ap-freeai"]).toBeUndefined();
    expect(pi.providers["ap-freeai"]).toBeUndefined();
    expect(upstreams.find(UPSTREAM_MODELS)).toHaveLength(0);
  });

  test("S-FREEAI-CATALOG-LIVE: with a key the live list is parsed (free rows only), cached, and a failed refresh keeps it", async () => {
    home = await makeHome(FREEAI);
    seedKey();
    upstreams.script(UPSTREAM_MODELS, modelsOk);
    const s = await serve();
    await startFetchesEnded(home);
    const auth = { authorization: `Bearer ${s.token}` };
    const listed = await fetch(`${s.url}/openai/v1/models`, { headers: auth });
    expect([listed.status, listed.headers.get("x-proxy-models-source")]).toEqual([200, "freeai=live"]);
    expect(((await listed.json()) as { data: { id: string }[] }).data.map((m) => m.id)).toEqual([MODEL]);
    const requests = upstreams.find(UPSTREAM_MODELS);
    expect(requests).toHaveLength(1);
    expect([requests[0]!.headers["authorization"], requests[0]!.headers["accept"]]).toEqual([`Bearer ${KEY}`, "application/json"]);
    const detailed = await fetch(`${s.url}/proxy/v1/models?provider=freeai`, { headers: auth });
    const catalog = ((await detailed.json()) as { catalogs: { provider: string; source: string; models: { id: string; name: string; contextWindow?: number; maxOutputTokens?: number; description?: string; input?: string[]; toolCall?: boolean; structuredOutput?: boolean; reasoning?: boolean; sources: Record<string, string> }[] }[] }).catalogs[0]!;
    expect([catalog.provider, catalog.source, catalog.models.map((m) => m.id)]).toEqual(["freeai", "live", [MODEL]]);
    expect(catalog.models[0]).toMatchObject({
      name: "Auto Coding",
      contextWindow: 128000,
      maxOutputTokens: 16000,
      description: "Code, tests and debugging",
      input: ["text", "image"],
      toolCall: true,
      structuredOutput: true,
      reasoning: false,
      sources: { name: "provider:freeai", description: "provider:freeai", toolCall: "provider:freeai" },
    });

    upstreams.script(UPSTREAM_MODELS, () => new Response('{"error":"down"}', { status: 500, headers: { "content-type": "application/json" } }));
    const refreshed = await fetch(`${s.url}/proxy/v1/models/refresh?provider=freeai`, { method: "POST", headers: auth });
    expect(refreshed.status).toBe(200);
    const after = ((await refreshed.json()) as { catalogs: { source: string; models: { id: string }[] }[] }).catalogs[0]!;
    // A failed refresh keeps the list fetched live (existing gateway rule; the provider lists the kept live catalog).
    expect([after.source, after.models.map((m) => m.id)]).toEqual(["live", [MODEL]]);
    expect(upstreams.find(UPSTREAM_MODELS)).toHaveLength(2);
  });

  test("S-FREEAI-CATALOG-NEG-MALFORMED, S-FREEAI-CATALOG-NEG-HTTP: malformed or failing /models keeps builtin and logs the failure", async () => {
    for (const answer of [
      () => new Response("not json", { status: 200, headers: { "content-type": "application/json" } }),
      () => new Response('{"object":"list","data":"x"}', { status: 200, headers: { "content-type": "application/json" } }),
      () => new Response('{"error":"boom"}', { status: 500, headers: { "content-type": "application/json" } }),
    ]) {
      home = await makeHome(FREEAI);
      seedKey();
      upstreams.script(UPSTREAM_MODELS, answer, answer);
      const s = await serve();
      const auth = { authorization: `Bearer ${s.token}` };
      const listed = await fetch(`${s.url}/openai/v1/models`, { headers: auth });
      expect([listed.status, listed.headers.get("x-proxy-models-source")]).toEqual([200, "freeai=static"]);
      expect(((await listed.json()) as { data: { id: string }[] }).data.map((m) => m.id)).toEqual(BUILTIN_IDS);
      expect(upstreams.find(UPSTREAM_MODELS)).toHaveLength(1);
      expect(await loggedEventually(home, "WARN freeai: model list")).toContain("WARN freeai: model list");
      await daemon!.stop();
      daemon = undefined;
      removeTemporary(home.dir);
      home = undefined;
      resetUpstreams();
    }
  });

  test("S-FREEAI-CATALOG-EDGE: malformed rows are dropped and every documented capability/absent field maps", async () => {
    home = await makeHome(FREEAI);
    seedKey();
    const edge = JSON.stringify({
      object: "list",
      data: [
        null,
        "text",
        { object: "not-model", free: true },
        { object: "model", free: false, id: "paid/model" },
        { object: "model", free: true, id: "" },
        { object: "model", free: true, id: 123 },
        { object: "model", free: true, id: "auto/minimal:free" },
        {
          object: "model",
          free: true,
          id: "auto/text-only:free",
          name: "Text Only",
          description: "Text only",
          created: -1,
          capabilities: { vision: false, tool_calling: "not-boolean", structured_output: false, reasoning: true },
        },
      ],
    });
    upstreams.script(UPSTREAM_MODELS, () => new Response(edge, { status: 200, headers: { "content-type": "application/json" } }));
    const s = await serve();
    await startFetchesEnded(home);
    const listed = await fetch(`${s.url}/openai/v1/models`, { headers: { authorization: `Bearer ${s.token}` } });
    expect([listed.status, listed.headers.get("x-proxy-models-source")]).toEqual([200, "freeai=live"]);
    expect(((await listed.json()) as { data: { id: string }[] }).data.map((m) => m.id)).toEqual([
      "freeai/auto/minimal:free",
      "freeai/auto/text-only:free",
    ]);
    const detailed = await fetch(`${s.url}/proxy/v1/models?provider=freeai`, { headers: { authorization: `Bearer ${s.token}` } });
    const catalog = ((await detailed.json()) as { catalogs: { models: Record<string, unknown>[] }[] }).catalogs[0]!;
    expect(catalog.models.map((m) => [m["id"], m["name"], m["description"], m["input"], m["toolCall"], m["structuredOutput"], m["reasoning"], m["createdAt"]])).toEqual([
      ["freeai/auto/minimal:free", "auto/minimal:free", undefined, undefined, undefined, undefined, undefined, undefined],
      ["freeai/auto/text-only:free", "Text Only", "Text only", ["text"], undefined, false, true, undefined],
    ]);
  });

  test("S-FREEAI-CATALOG-MALFORMED-AT-START: the daemon still starts on malformed /models JSON with builtin models", async () => {
    home = await makeHome(FREEAI);
    seedKey();
    upstreams.script(UPSTREAM_MODELS, () => new Response("{", { status: 200, headers: { "content-type": "application/json" } }));
    const s = await serve();
    const listed = await fetch(`${s.url}/openai/v1/models`, { headers: { authorization: `Bearer ${s.token}` } });
    expect([listed.status, listed.headers.get("x-proxy-models-source")]).toEqual([200, "freeai=static"]);
  });
});

describe("FreeAI chat and access control (S-FREEAI-CHAT)", () => {
  test("S-FREEAI-CHAT: native chat JSON and SSE stream reach /chat/completions with the bare model and bearer key; answers unchanged", async () => {
    home = await makeHome(FREEAI);
    seedKey();
    upstreams.script(UPSTREAM_MODELS, modelsOk, modelsOk);
    upstreams.script(
      UPSTREAM_CHAT,
      () => new Response(CHAT_ANSWER, { status: 200, headers: { "content-type": "application/json", "x-request-id": "req-freeai-1", "set-cookie": "s" } }),
      () => new Response(STREAM_BODY, { status: 200, headers: { "content-type": "text/event-stream", "x-request-id": "req-freeai-2" } }),
    );
    const s = await serve();
    const auth = { authorization: `Bearer ${s.token}` };

    const chat = await post(`${s.url}/openai/v1/chat/completions`, auth, { model: MODEL, messages: [{ role: "user", content: "ping" }], stream: false });
    expect([chat.status, chat.headers.get("content-type"), chat.headers.get("x-request-id")]).toEqual([200, "application/json", "req-freeai-1"]);
    expect(await chat.text()).toBe(CHAT_ANSWER);

    const stream = await post(`${s.url}/openai/v1/chat/completions`, auth, { model: MODEL, messages: [{ role: "user", content: "ping" }], stream: true });
    expect([stream.status, stream.headers.get("content-type"), stream.headers.get("x-request-id")]).toEqual([200, "text/event-stream", "req-freeai-2"]);
    expect(await stream.text()).toBe(STREAM_BODY);

    const sent = upstreams.find(UPSTREAM_CHAT);
    expect(sent).toHaveLength(2);
    expect([sent[0]!.method, sent[0]!.path, sent[0]!.headers["authorization"], sent[0]!.headers["content-type"]]).toEqual(["POST", UPSTREAM_CHAT, `Bearer ${KEY}`, "application/json"]);
    expect(JSON.parse(sent[0]!.body)).toEqual({ model: "auto/coding:free", messages: [{ role: "user", content: "ping" }], stream: false });
    expect(JSON.parse(sent[1]!.body)).toEqual({ model: "auto/coding:free", messages: [{ role: "user", content: "ping" }], stream: true });
    expect(sent[1]!.headers["authorization"]).toBe(`Bearer ${KEY}`);
  });

  test("S-FREEAI-CHAT-NEG-FORMAT: Anthropic Messages, OpenAI Responses and Gemini calls are 400 unsupported_feature with zero upstream chat calls", async () => {
    home = await makeHome(FREEAI);
    seedKey();
    upstreams.script(UPSTREAM_MODELS, modelsOk);
    const s = await serve();
    const auth = { authorization: `Bearer ${s.token}` };
    const reason = "freeai/auto/coding:free (it accepts openai-chat; the proxy does not translate between formats) cannot carry: ";
    const cases: [string, Record<string, string>, unknown, string, unknown][] = [
      [
        `${s.url}/anthropic/v1/messages`,
        { "x-api-key": s.token, "anthropic-version": "2023-06-01" },
        { model: MODEL, max_tokens: 16, messages: [{ role: "user", content: "ping" }] },
        `${reason}anthropic-messages_format`,
        { type: "error", error: { type: "invalid_request_error" } },
      ],
      [
        `${s.url}/openai/v1/responses`,
        auth,
        { model: MODEL, input: "ping" },
        `${reason}openai-responses_format`,
        { error: { type: "unsupported_feature", param: null, code: "unsupported_feature" } },
      ],
      [
        `${s.url}/gemini/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`,
        { "x-goog-api-key": s.token },
        { contents: [{ parts: [{ text: "ping" }] }] },
        `${reason}gemini_format`,
        { error: { code: 400, status: "INVALID_ARGUMENT" } },
      ],
    ];
    for (const [url, headers, body, message, dialect] of cases) {
      const answer = await post(url, headers, body);
      expect(answer.status).toBe(400);
      const parsed = (await answer.json()) as Record<string, unknown>;
      expect((parsed["error"] as { message: string }).message).toBe(message);
      const expected = dialect as { type?: string; error: Record<string, unknown> };
      if (expected.type !== undefined) expect(parsed["type"]).toBe(expected.type);
      for (const [key, value] of Object.entries(expected.error)) expect((parsed["error"] as Record<string, unknown>)[key]).toBe(value);
    }
    expect(upstreams.find(UPSTREAM_CHAT)).toHaveLength(0);
  });

  test("S-FREEAI-CHAT-NEG-KEY: chat without a stored key is 401 provider_auth_required with zero upstream calls; no account is written", async () => {
    home = await makeHome(FREEAI);
    const s = await serve();
    const answer = await post(`${s.url}/openai/v1/chat/completions`, { authorization: `Bearer ${s.token}` }, { model: MODEL, messages: [{ role: "user", content: "ping" }], stream: false });
    expect(answer.status).toBe(401);
    expect(await answer.json()).toEqual({ error: { message: `freeai: no active account; run \`accounts-proxy login freeai\``, type: "provider_auth_required", param: null, code: "provider_auth_required" } });
    expect(upstreams.find(UPSTREAM_CHAT)).toHaveLength(0);
    expect(pool()).toBeUndefined();
  });

  test("S-FREEAI-CHAT-NEG-UPSTREAM: 400/401/403/413/429/502/503/504 pass through with x-request-id and retry-after; one call each, no rotation", async () => {
    home = await makeHome(FREEAI);
    seedKey();
    upstreams.script(UPSTREAM_MODELS, modelsOk);
    const statuses = [400, 401, 403, 413, 429, 502, 503, 504];
    for (const status of statuses) {
      const body = JSON.stringify({ error: { code: `upstream_${status}`, message: "vendor answer" } });
      const headers: Record<string, string> = { "content-type": "application/json", "x-request-id": `req-${status}` };
      if (status === 429) headers["retry-after"] = "7";
      upstreams.script(UPSTREAM_CHAT, () => new Response(body, { status, headers }));
    }
    const s = await serve();
    const auth = { authorization: `Bearer ${s.token}` };
    for (const [index, status] of statuses.entries()) {
      const answer = await post(`${s.url}/openai/v1/chat/completions`, auth, { model: MODEL, messages: [{ role: "user", content: "ping" }], stream: false });
      expect(answer.status).toBe(status);
      expect(answer.headers.get("x-request-id")).toBe(`req-${status}`);
      expect(answer.headers.get("retry-after")).toBe(status === 429 ? "7" : null);
      expect(await answer.text()).toBe(JSON.stringify({ error: { code: `upstream_${status}`, message: "vendor answer" } }));
      expect(upstreams.find(UPSTREAM_CHAT)).toHaveLength(index + 1);
    }
    const sent = upstreams.find(UPSTREAM_CHAT);
    expect(sent.map((r) => r.headers["authorization"])).toEqual(statuses.map(() => `Bearer ${KEY}`));
  });

  test("S-FREEAI-CHAT-NEG-AUTH: missing or invalid proxy token is 401 unauthorized before any key read or upstream call", async () => {
    home = await makeHome(FREEAI);
    seedKey();
    upstreams.script(UPSTREAM_MODELS, modelsOk);
    const s = await serve();
    const body = { model: MODEL, messages: [{ role: "user", content: "ping" }], stream: false };
    for (const headers of [{}, { authorization: "Bearer wrong" }, { authorization: "Basic abc" }]) {
      const answer = await post(`${s.url}/openai/v1/chat/completions`, headers, body);
      expect([answer.status, await answer.json()]).toEqual([401, { error: { message: "missing or invalid accounts-proxy token", type: "unauthorized", param: null, code: "unauthorized" } }]);
    }
    expect(upstreams.find(UPSTREAM_CHAT)).toHaveLength(0);
  });
});
