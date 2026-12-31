// Component specification tests for packages/provider-freeai (design 2026-12-30-14-31-freeai-provider-tier-tests.md):
// real FreeAiCatalogSource, FreeAiKeyLogin, GatewayModelList, GatewayCatalog and GatewayProvider with fake ports.
import { describe, expect, test } from "bun:test";
import { ProviderAuthRequiredError, UnsupportedFeatureError } from "@accounts-proxy/core/domain/errors.ts";
import type { ProviderId } from "@accounts-proxy/core/domain/models.ts";
import type { RawRequest } from "@accounts-proxy/core/domain/wire.ts";
import type { HashPort } from "@accounts-proxy/core/ports/outbound/system.ts";
import { FREEAI_BUILTIN } from "@accounts-proxy/provider-freeai/domain/builtin-models.ts";
import { FREEAI_SPEC } from "@accounts-proxy/provider-freeai/domain/freeai.ts";
import { FreeAiCatalogSource, FreeAiKeyLogin } from "@accounts-proxy/provider-freeai/adapters/outbound/freeai-adapters.ts";
import { GatewayCatalog, GatewayModelList } from "@accounts-proxy/provider-gateway/adapters/outbound/gateway-catalog.ts";
import { GatewayProvider } from "@accounts-proxy/provider-gateway/adapters/outbound/gateway-provider.ts";
import { GatewayCatalogPort, GatewayKeySessionPort, type GatewayListing, type KeySession } from "@accounts-proxy/provider-gateway/ports/outbound/gateway.ts";
import { collect, FixedClock, MemoryKeyValueStore, MemoryLogger, ScriptedTransport } from "@accounts-proxy/test-support/fakes.ts";

const KEY = "freeai-test-key";
const API_BASE = "https://www.freeai.com/api/v1";
const MAX_AGE_MS = 10 * 60_000;
const VALID_LIST = JSON.stringify({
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
      capabilities: { tool_calling: true, reasoning: false, vision: true, structured_output: true, streaming: true },
    },
  ],
});
const VALID_MODELS = [
  {
    id: "auto/coding:free",
    displayName: "Auto Coding",
    contextWindow: 128000,
    maxOutputTokens: 16000,
    createdAt: "2023-11-14T22:13:20.000Z",
    formats: ["openai-chat"],
    details: { description: "Code, tests and debugging", input: ["text", "image"], toolCall: true, structuredOutput: true, reasoning: false },
  },
];

class Session extends GatewayKeySessionPort {
  constructor(private readonly key: string | undefined) {
    super();
  }
  async active(): Promise<KeySession> {
    if (this.key === undefined) throw new ProviderAuthRequiredError("freeai" as unknown as ProviderId, "no active account");
    return { accountId: "key-01020304", key: this.key };
  }
  async optionalKey(): Promise<string | undefined> {
    return this.key;
  }
}

class Hash implements HashPort {
  sha256() {
    return Uint8Array.from([1, 2, 3, 4, 5]);
  }
}

const catalogOf = (transport: ScriptedTransport, key: string | undefined, store = new MemoryKeyValueStore()) => {
  const clock = new FixedClock();
  const logger = new MemoryLogger();
  const source = new FreeAiCatalogSource(transport, API_BASE);
  const list = new GatewayModelList("freeai" as unknown as ProviderId, source, new Session(key), store, clock, logger, FREEAI_BUILTIN, MAX_AGE_MS);
  return { catalog: new GatewayCatalog(list), clock, logger, source, store };
};

describe("FreeAI catalog graph (S-FREEAI-CATALOG)", () => {
  test("S-FREEAI-CATALOG-LIVE: live list with the key, cache within max age, background read after", async () => {
    const transport = new ScriptedTransport(() => ({ status: 200, headers: { "content-type": "application/json" }, body: VALID_LIST }));
    const { catalog, clock, logger, store } = catalogOf(transport, KEY);
    expect(await catalog.listing()).toEqual({ source: "live", models: VALID_MODELS as never });
    expect(transport.requests).toHaveLength(1);
    expect(transport.requests[0]).toMatchObject({
      method: "GET",
      url: "https://www.freeai.com/api/v1/models",
      headers: { accept: "application/json", authorization: `Bearer ${KEY}` },
      timeoutMs: 30000,
    });
    expect(transport.requests[0]!.body).toBeUndefined();
    expect(store.values.get("freeai/model-catalog") as unknown).toEqual({ version: 2, fetchedAt: clock.now(), models: VALID_MODELS });
    expect(await catalog.listing()).toEqual({ source: "live", models: VALID_MODELS as never });
    expect(transport.requests).toHaveLength(1);
    clock.time += MAX_AGE_MS - 1;
    await catalog.listing();
    expect(transport.requests).toHaveLength(1);
    clock.time += 1;
    await catalog.listing();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(transport.requests).toHaveLength(2);
    expect(logger.lines.at(-1)).toMatch(/^INFO freeai: model list stale → live: 1 models \(\d+ ms\)$/);
  });

  test("S-FREEAI-CATALOG-STATIC: no key returns the built-in list with zero upstream calls", async () => {
    const transport = new ScriptedTransport(() => ({ status: 200, body: VALID_LIST }));
    const { catalog } = catalogOf(transport, undefined);
    expect(await catalog.listing()).toEqual({ source: "static", models: FREEAI_BUILTIN });
    expect(FREEAI_BUILTIN.map((m) => m.id)).toEqual(["auto/coding:free", "auto/chat:free", "auto/reasoning:free"]);
    expect(transport.requests).toEqual([]);
  });

  test("S-FREEAI-CATALOG-NEG-HTTP: a 500 list falls back to builtin and logs one failure", async () => {
    const transport = new ScriptedTransport(() => ({ status: 500, body: '{"error":"down"}' }));
    const { catalog, logger } = catalogOf(transport, KEY);
    expect(await catalog.listing()).toEqual({ source: "static", models: FREEAI_BUILTIN });
    expect(transport.requests).toHaveLength(1);
    expect(logger.lines).toHaveLength(2);
    expect(logger.lines[0]).toBe("INFO freeai: model list first use: fetching");
    expect(logger.lines[1]).toMatch(/^WARN freeai: model list first use → failed after \d+ ms \(model list HTTP 500\) → the built-in list: 3 models$/);
  });

  test("S-FREEAI-CATALOG-NEG-MALFORMED: malformed JSON keeps builtin; a failed refresh keeps the previous valid list", async () => {
    const malformed = new ScriptedTransport(() => ({ status: 200, body: '{"object":"list","data":"x"}' }));
    const first = catalogOf(malformed, KEY);
    expect(await first.catalog.listing()).toEqual({ source: "static", models: FREEAI_BUILTIN });
    expect(first.logger.lines).toHaveLength(2);
    expect(first.logger.lines[0]).toBe("INFO freeai: model list first use: fetching");
    expect(first.logger.lines[1]).toMatch(/^WARN freeai: model list first use → failed after \d+ ms \(.*freeai: model list is not an object with a data array.*\) → the built-in list: 3 models$/);

    let fail = false;
    const transport = new ScriptedTransport(() => (fail ? { status: 503, body: "{}" } : { status: 200, body: VALID_LIST }));
    const { catalog, logger } = catalogOf(transport, KEY);
    expect((await catalog.listing()).source).toBe("live");
    fail = true;
    expect(await catalog.refresh()).toEqual({ source: "cache", models: VALID_MODELS as never });
    expect(transport.requests).toHaveLength(2);
    expect(logger.lines.at(-1)).toMatch(/^WARN freeai: model list refresh → failed after \d+ ms \(model list HTTP 503\) → the list fetched .*: 1 models$/);
  });
});

describe("FreeAiKeyLogin (component)", () => {
  test("S-FREEAI-LOGIN-POS: 200 accepts the key as the hash identity and sends GET /models with bearer auth", async () => {
    const transport = new ScriptedTransport(() => ({ status: 200, headers: { "content-type": "application/json" }, body: VALID_LIST }));
    const login = new FreeAiKeyLogin(new Hash(), transport, API_BASE);
    expect([login.provider, login.question]).toEqual(["freeai", "FreeAI API key (freeai.com/settings/api): "]);
    const account = await login.account(KEY);
    expect({ ...account, provider: String(account.provider) }).toEqual({ provider: "freeai", id: "key-01020304", label: "key-01020304", data: { apiKey: KEY } });
    expect(transport.requests).toHaveLength(1);
    expect(transport.requests[0]!.headers["authorization"]).toBe(`Bearer ${KEY}`);
  });

  test("S-FREEAI-LOGIN-NEG-REFUSED: 401/403/500 fail cleanly without leaking the key", async () => {
    for (const status of [401, 403, 500]) {
      const transport = new ScriptedTransport(() => ({ status, headers: { "content-type": "application/json" }, body: JSON.stringify({ error: `refused ${KEY}` }) }));
      const login = new FreeAiKeyLogin(new Hash(), transport, API_BASE);
      const error = await login.account(KEY).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ProviderAuthRequiredError);
      expect((error as Error).message).toBe(`freeai: the key was refused: HTTP ${status}; run \`accounts-proxy login freeai\``);
      expect((error as Error).message).not.toContain(KEY);
    }
  });
});

const raw = (fields: Partial<RawRequest> = {}): RawRequest => ({
  format: "openai-chat",
  path: "/v1/chat/completions",
  query: {},
  headers: { accept: "application/json" },
  body: '{"model":"freeai/auto/coding:free","messages":[{"role":"user","content":"ping"}],"stream":false}',
  lossy: false,
  ...fields,
});

class Listing extends GatewayCatalogPort {
  async listing(): Promise<GatewayListing> {
    return { source: "live", models: VALID_MODELS as never };
  }
  async refresh(): Promise<GatewayListing> {
    return { source: "live", models: VALID_MODELS as never };
  }
}

const provider = (transport: ScriptedTransport, key: string | undefined) => {
  const logger = new MemoryLogger();
  return { provider: new GatewayProvider(FREEAI_SPEC, new Session(key), new Listing(), transport, logger), logger };
};

describe("FreeAI provider routing (S-FREEAI-CHAT)", () => {
  test("S-FREEAI-CHAT: nativeFormats is openai-chat only for listed models; models expose the spec provider", async () => {
    const transport = new ScriptedTransport(() => ({ status: 200, body: "" }));
    const { provider: p } = provider(transport, KEY);
    expect(String(p.id)).toBe("freeai");
    expect([...(await p.nativeFormats("auto/coding:free"))!]).toEqual(["openai-chat"]);
    expect(await p.nativeFormats("absent")).toBeUndefined();
    const catalog = await p.models();
    expect(String(catalog.provider)).toBe("freeai");
    expect(catalog.formats).toEqual([]);
    expect({ provider: String(catalog.models[0]!.address.provider), model: catalog.models[0]!.address.model }).toEqual({ provider: "freeai", model: "auto/coding:free" });
  });

  test("S-FREEAI-CHAT: native chat JSON forwards the bare model, bearer key and exact endpoint", async () => {
    const transport = new ScriptedTransport(() => ({
      status: 200,
      headers: { "content-type": "application/json", "x-request-id": "req-freeai-1", "set-cookie": "s" },
      body: '{"id":"chatcmpl-1","object":"chat.completion","model":"auto/coding:free","choices":[{"index":0,"message":{"role":"assistant","content":"pong"},"finish_reason":"stop"}]}',
    }));
    const { provider: p, logger } = provider(transport, KEY);
    const signal = new AbortController().signal;
    const response = await p.passthrough("auto/coding:free", raw({ signal }));
    expect([response.status, response.headers]).toEqual([200, { "content-type": "application/json", "x-request-id": "req-freeai-1" }]);
    expect(await collect(response.body)).toEqual([
      '{"id":"chatcmpl-1","object":"chat.completion","model":"auto/coding:free","choices":[{"index":0,"message":{"role":"assistant","content":"pong"},"finish_reason":"stop"}]}',
    ]);
    expect(transport.requests).toEqual([
      {
        method: "POST",
        url: "https://www.freeai.com/api/v1/chat/completions",
        headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${KEY}` },
        body: '{"model":"auto/coding:free","messages":[{"role":"user","content":"ping"}],"stream":false}',
        signal,
      },
    ]);
    expect(logger.lines).toEqual(["INFO freeai: openai-chat model=auto/coding:free -> HTTP 200"]);
  });

  test("S-FREEAI-CHAT-NEG-FORMAT: Messages, Responses and Gemini are refused with zero upstream calls", async () => {
    expect(FREEAI_SPEC.endpoints["openai-chat"]).toEqual({ path: "/chat/completions" });
    expect([FREEAI_SPEC.endpoints["anthropic-messages"], FREEAI_SPEC.endpoints["openai-responses"], FREEAI_SPEC.endpoints.gemini]).toEqual([undefined, undefined, undefined]);
    const cases: [RawRequest["format"], string, string][] = [
      ["anthropic-messages", "/v1/messages", '{"model":"freeai/auto/coding:free","messages":[{"role":"user","content":"ping"}],"max_tokens":16}'],
      ["openai-responses", "/v1/responses", '{"model":"freeai/auto/coding:free","input":"ping"}'],
      ["gemini", "/v1beta/models/freeai%2Fauto%2Fcoding:free:generateContent", '{"contents":[{"parts":[{"text":"ping"}]}]}'],
    ];
    for (const [format, path, body] of cases) {
      const transport = new ScriptedTransport(() => ({ status: 200, body: "{}" }));
      const { provider: p } = provider(transport, KEY);
      const error = await p.passthrough("auto/coding:free", raw({ format, path, body })).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UnsupportedFeatureError);
      expect((error as Error).message).toBe(`freeai (no native endpoint for this format; the proxy does not translate between formats) cannot carry: ${format}_format`);
      expect(transport.requests).toEqual([]);
    }
  });

  test("S-FREEAI-CHAT-NEG-KEY: no stored key needs a login and sends nothing", async () => {
    const transport = new ScriptedTransport(() => ({ status: 200, body: "{}" }));
    const { provider: p } = provider(transport, undefined);
    await expect(p.passthrough("auto/coding:free", raw())).rejects.toThrow("freeai: no active account; run `accounts-proxy login freeai`");
    expect(transport.requests).toEqual([]);
  });

  test("S-FREEAI-CHAT-NEG-UPSTREAM: 400/401/403/413/429/502/503/504 pass through unchanged with x-request-id and retry-after, no retry", async () => {
    for (const status of [400, 401, 403, 413, 429, 502, 503, 504]) {
      const body = JSON.stringify({ error: { code: `upstream_${status}`, message: "vendor answer" } });
      const headers: Record<string, string> = { "content-type": "application/json", "x-request-id": `req-${status}` };
      if (status === 429) headers["retry-after"] = "7";
      const transport = new ScriptedTransport(() => ({ status, headers, body }));
      const { provider: p, logger } = provider(transport, KEY);
      const response = await p.passthrough("auto/coding:free", raw());
      const expectedHeaders: Record<string, string> = { "content-type": "application/json", "x-request-id": `req-${status}` };
      if (status === 429) expectedHeaders["retry-after"] = "7";
      expect([response.status, response.headers]).toEqual([status, expectedHeaders]);
      expect(await collect(response.body)).toEqual([body]);
      expect(transport.requests).toHaveLength(1);
      expect(transport.requests[0]!.headers["authorization"]).toBe(`Bearer ${KEY}`);
      expect(logger.lines).toEqual([`INFO freeai: openai-chat model=auto/coding:free -> HTTP ${status}`]);
    }
    const transport = new ScriptedTransport(() => ({ status: 429, headers: { "content-type": "application/json" }, body: "{}" }));
    const { provider: p } = provider(transport, KEY);
    expect((await p.passthrough("auto/coding:free", raw())).headers).toEqual({ "content-type": "application/json" });
  });

  test("S-FREEAI-CHAT-STREAM: SSE headers and chunks are unchanged, including a late error event", async () => {
    const parts = [
      'data: {"id":"1","choices":[{"delta":{"content":"po"}}]}\n\n',
      'data: {"error":{"message":"late failure","request_id":"req-2"}}\n\n',
      "data: [DONE]\n\n",
    ];
    const transport = new ScriptedTransport(() => ({ status: 200, headers: { "content-type": "text/event-stream", "x-request-id": "req-2" }, body: parts }));
    const { provider: p } = provider(transport, KEY);
    const response = await p.passthrough("auto/coding:free", raw({ body: '{"model":"freeai/auto/coding:free","messages":[{"role":"user","content":"ping"}],"stream":true}' }));
    expect([response.status, response.headers]).toEqual([200, { "content-type": "text/event-stream", "x-request-id": "req-2" }]);
    expect(await collect(response.body)).toEqual(parts);
    expect(transport.requests).toHaveLength(1);
  });

  test("S-FREEAI-CHAT-NEG-TIMEOUT: transport timeout and cancellation errors propagate with no swallowed error", async () => {
    const timeout = new ScriptedTransport(() => {
      throw new Error("upstream timeout");
    });
    const first = provider(timeout, KEY);
    await expect(first.provider.passthrough("auto/coding:free", raw())).rejects.toThrow("upstream timeout");
    expect(first.logger.lines).toEqual([]);

    const cancelled = new ScriptedTransport((request) => {
      if (request.signal?.aborted) throw new Error("request cancelled");
      return { status: 200, body: "{}" };
    });
    const second = provider(cancelled, KEY);
    const controller = new AbortController();
    controller.abort();
    await expect(second.provider.passthrough("auto/coding:free", raw({ signal: controller.signal }))).rejects.toThrow("request cancelled");
    expect(second.logger.lines).toEqual([]);
  });
});
