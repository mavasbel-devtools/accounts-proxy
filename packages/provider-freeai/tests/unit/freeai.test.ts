// Unit specification tests for packages/provider-freeai (design 2026-12-30-14-31-freeai-provider-tier-tests.md).
// Independent oracles: literal JSON fixtures, literal expected objects, captured FreeAI OpenAPI/llms facts.
import { describe, expect, test } from "bun:test";
import { ProviderAuthRequiredError } from "@accounts-proxy/core/domain/errors.ts";
import { HashPort } from "@accounts-proxy/core/ports/outbound/system.ts";
import { FREEAI_BUILTIN } from "@accounts-proxy/provider-freeai/domain/builtin-models.ts";
import { API_ORIGIN, FREEAI_SPEC, MODELS_PATH, parseModels } from "@accounts-proxy/provider-freeai/domain/freeai.ts";
import { FreeAiCatalogSource, FreeAiKeyLogin } from "@accounts-proxy/provider-freeai/adapters/outbound/freeai-adapters.ts";
import { ScriptedTransport } from "@accounts-proxy/test-support/fakes.ts";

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
      capabilities: { tool_calling: true, tool_selection_only: false, reasoning: false, vision: true, streaming: true, structured_output: true },
    },
    {
      id: "auto/chat:free",
      object: "model",
      created: 1700000001,
      owned_by: "freeai",
      name: "",
      description: "",
      free: true,
      capabilities: { tool_calling: false, reasoning: true, vision: false },
    },
  ],
});

describe("FreeAiSpec constants", () => {
  test("S-FREEAI-CHAT: captured origin, paths, bearer endpoint, x-request-id and only openai-chat", () => {
    expect(API_ORIGIN).toBe("https://www.freeai.com");
    expect(MODELS_PATH).toBe("/models");
    expect({ ...FREEAI_SPEC, provider: String(FREEAI_SPEC.provider) }).toEqual({
      provider: "freeai",
      apiBase: "https://www.freeai.com/api/v1",
      endpoints: { "openai-chat": { path: "/chat/completions" } },
      requestIdHeader: "x-request-id",
    });
    expect([FREEAI_SPEC.endpoints["openai-chat"], FREEAI_SPEC.endpoints["openai-responses"], FREEAI_SPEC.endpoints["anthropic-messages"], FREEAI_SPEC.endpoints.gemini]).toEqual([
      { path: "/chat/completions" },
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe("FREEAI_BUILTIN", () => {
  test("S-FREEAI-CATALOG-STATIC: the three documented Auto routes, 128000 context, chat format only", () => {
    expect(FREEAI_BUILTIN).toEqual([
      { id: "auto/coding:free", displayName: "auto/coding:free", contextWindow: 128000, formats: ["openai-chat"] },
      { id: "auto/chat:free", displayName: "auto/chat:free", contextWindow: 128000, formats: ["openai-chat"] },
      { id: "auto/reasoning:free", displayName: "auto/reasoning:free", contextWindow: 128000, formats: ["openai-chat"] },
    ]);
  });
});

describe("parseModels", () => {
  test("S-FREEAI-CATALOG-LIVE: valid free rows in order with literal mapped fields", () => {
    expect(parseModels(VALID_LIST)).toEqual([
      {
        id: "auto/coding:free",
        displayName: "Auto Coding",
        contextWindow: 128000,
        maxOutputTokens: 16000,
        createdAt: "2023-11-14T22:13:20.000Z",
        formats: ["openai-chat"],
        details: { description: "Code, tests and debugging", input: ["text", "image"], toolCall: true, structuredOutput: true, reasoning: false },
      },
      {
        id: "auto/chat:free",
        displayName: "auto/chat:free",
        createdAt: "2023-11-14T22:13:21.000Z",
        formats: ["openai-chat"],
        details: { input: ["text"], toolCall: false, reasoning: true },
      },
    ]);
  });

  test("S-FREEAI-CATALOG-NEG-MALFORMED: root not an object with a data array throws; an empty list is valid", () => {
    const message = "freeai: model list is not an object with a data array";
    for (const bad of ["null", "[]", "{}", '{"data":"x"}', '{"object":"list","data":null}', '"text"']) {
      expect(() => parseModels(bad)).toThrow(message);
    }
    expect(() => parseModels("{")).toThrow("freeai: model list is not valid JSON");
    expect(parseModels('{"object":"list","data":[]}')).toEqual([]);
  });

  test("S-FREEAI-CATALOG-NEG-ROWS: rows without object=model, free=true and a nonempty string id are skipped", () => {
    const body = JSON.stringify({
      object: "list",
      data: [
        { id: "good", object: "model", name: "Good", free: true },
        { id: "not-free", object: "model", name: "Paid", free: false },
        { id: "no-free", object: "model", name: "Missing" },
        { id: "wrong-object", object: "ending", name: "Wrong", free: true },
        { id: "", object: "model", name: "Empty", free: true },
        { id: 7, object: "model", name: "Number", free: true },
        { object: "model", name: "No id", free: true },
        null,
        "row",
      ],
    });
    expect(parseModels(body)).toEqual([{ id: "good", displayName: "Good", formats: ["openai-chat"] }]);
  });

  test("S-FREEAI-CATALOG-NEG-ROWS: duplicates stay in order; unknown fields and capability keys are ignored", () => {
    const body = JSON.stringify({
      object: "list",
      data: [
        { id: "dup", object: "model", free: true, mystery: "x", capabilities: { tool_calling: true, mystery: true } },
        { id: "dup", object: "model", free: true, name: "Second" },
      ],
    });
    expect(parseModels(body)).toEqual([
      { id: "dup", displayName: "dup", formats: ["openai-chat"], details: { toolCall: true } },
      { id: "dup", displayName: "Second", formats: ["openai-chat"] },
    ]);
  });

  test("S-FREEAI-CATALOG-NEG-FIELDS: missing or invalid created/context/max fields are omitted; valid rows survive", () => {
    const body = JSON.stringify({
      object: "list",
      data: [
        { id: "m1", object: "model", free: true, created: "1700000000", context_length: 0, max_output_tokens: -5 },
        { id: "m2", object: "model", free: true, created: 1.5, context_length: "128000", max_output_tokens: 1.5 },
        { id: "m3", object: "model", free: true, created: 0, context_length: 128000, max_output_tokens: 4096 },
      ],
    });
    expect(parseModels(body)).toEqual([
      { id: "m1", displayName: "m1", formats: ["openai-chat"] },
      { id: "m2", displayName: "m2", formats: ["openai-chat"] },
      { id: "m3", displayName: "m3", contextWindow: 128000, maxOutputTokens: 4096, createdAt: "1970-01-01T00:00:00.000Z", formats: ["openai-chat"] },
    ]);
  });

  test("S-FREEAI-CATALOG: capabilities true/false/absent and non-boolean values", () => {
    const body = JSON.stringify({
      object: "list",
      data: [
        { id: "a", object: "model", free: true, capabilities: { tool_calling: true, reasoning: false, vision: true, structured_output: true, streaming: true, tool_selection_only: true } },
        { id: "b", object: "model", free: true, capabilities: { tool_calling: false, vision: false } },
        { id: "c", object: "model", free: true, description: "Plain" },
        { id: "d", object: "model", free: true, capabilities: {} },
        { id: "e", object: "model", free: true, capabilities: { tool_calling: 1, reasoning: "yes", vision: "yes", structured_output: null } },
      ],
    });
    expect(parseModels(body)).toEqual([
      { id: "a", displayName: "a", formats: ["openai-chat"], details: { input: ["text", "image"], toolCall: true, structuredOutput: true, reasoning: false } },
      { id: "b", displayName: "b", formats: ["openai-chat"], details: { input: ["text"], toolCall: false } },
      { id: "c", displayName: "c", formats: ["openai-chat"], details: { description: "Plain" } },
      { id: "d", displayName: "d", formats: ["openai-chat"] },
      { id: "e", displayName: "e", formats: ["openai-chat"] },
    ]);
  });
});

class Hash extends HashPort {
  sha256() {
    return Uint8Array.from([1, 2, 3, 4, 5]);
  }
}

describe("FreeAiKeyLogin (unit, fake transport)", () => {
  const key = "freeai-test-key";
  const make = (status: number, body = "") => {
    const transport = new ScriptedTransport(() => ({ status, headers: { "content-type": "application/json" }, body }));
    const login = new FreeAiKeyLogin(new Hash(), transport, "https://www.freeai.com/api/v1");
    return { login, transport };
  };

  test("S-FREEAI-LOGIN-POS: exact question, key status check, bearer header, key-hash identity", async () => {
    const { login, transport } = make(200, '{"object":"list","data":[]}');
    expect([login.provider, login.question]).toEqual(["freeai", "FreeAI API key (freeai.com/settings/api): "]);
    const account = await login.account("freeai-test-key");
    expect({ ...account, provider: String(account.provider) }).toEqual({ provider: "freeai", id: "key-01020304", label: "key-01020304", data: { apiKey: key } });
    expect(transport.requests).toHaveLength(1);
    expect(transport.requests[0]).toMatchObject({
      method: "GET",
      url: "https://www.freeai.com/api/v1/models",
      headers: { accept: "application/json", authorization: `Bearer ${key}` },
      timeoutMs: 30000,
    });
    expect(transport.requests[0]!.body).toBeUndefined();
  });

  test("S-FREEAI-LOGIN-POS: a 200 with no JSON body still accepts the key (no body parse)", async () => {
    const { login } = make(200, "");
    expect((await login.account(" freeai-test-key ")).data).toEqual({ apiKey: key });
  });

  test("S-FREEAI-LOGIN-NEG-MISSING: a blank key fails before any request", async () => {
    const { login, transport } = make(200);
    expect(login.question).toBe("FreeAI API key (freeai.com/settings/api): ");
    await expect(login.account("   ")).rejects.toThrow("freeai: no API key entered; run `accounts-proxy login freeai`");
    expect(transport.requests).toEqual([]);
  });

  test("S-FREEAI-LOGIN-NEG-REFUSED: 401/403/other throw auth-required and never echo the key", async () => {
    for (const status of [401, 403, 500]) {
      const { login, transport } = make(status, JSON.stringify({ error: `bad key ${key}` }));
      const failure = await login.account(key).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(ProviderAuthRequiredError);
      expect((failure as Error).message).toBe(`freeai: the key was refused: HTTP ${status}; run \`accounts-proxy login freeai\``);
      expect((failure as Error).message).not.toContain(key);
      expect(transport.requests).toHaveLength(1);
      expect(transport.requests[0]!.url).toBe("https://www.freeai.com/api/v1/models");
    }
  });
});

describe("FreeAiCatalogSource (unit, fake transport)", () => {
  const source = (status: number, body = VALID_LIST) => {
    const transport = new ScriptedTransport(() => ({ status, headers: { "content-type": "application/json" }, body }));
    return { source: new FreeAiCatalogSource(transport, "https://www.freeai.com/api/v1"), transport };
  };

  test("S-FREEAI-CATALOG-LIVE: GET /models with the bearer key parsed into models", async () => {
    const { source: s, transport } = source(200);
    const models = await s.fetch("freeai-test-key");
    expect(models.map((m) => m.id)).toEqual(["auto/coding:free", "auto/chat:free"]);
    expect(transport.requests).toHaveLength(1);
    expect(transport.requests[0]).toMatchObject({
      method: "GET",
      url: "https://www.freeai.com/api/v1/models",
      headers: { accept: "application/json", authorization: "Bearer freeai-test-key" },
      timeoutMs: 30000,
    });
    expect(transport.requests[0]!.body).toBeUndefined();
  });

  test("S-FREEAI-CATALOG-STATIC: no key throws before any upstream call so the list cache stays static", async () => {
    const { source: s, transport } = source(500);
    await expect(s.fetch(undefined)).rejects.toThrow("freeai: no API key");
    expect(transport.requests).toEqual([]);
  });

  test("S-FREEAI-CATALOG-NEG-HTTP: a non-200 throws, never a partial list", async () => {
    for (const status of [401, 403, 500, 503]) {
      const { source: s, transport } = source(status, "{}");
      await expect(s.fetch("freeai-test-key")).rejects.toThrow(`model list HTTP ${status}`);
      expect(transport.requests).toHaveLength(1);
    }
  });

  test("S-FREEAI-CATALOG-NEG-MALFORMED: malformed JSON or a malformed root throws", async () => {
    await expect(source(200, "{").source.fetch("freeai-test-key")).rejects.toThrow("freeai: model list is not valid JSON");
    await expect(source(200, '{"object":"list"}').source.fetch("freeai-test-key")).rejects.toThrow("freeai: model list is not an object with a data array");
    await expect(source(200, '{"object":"list","data":"x"}').source.fetch("freeai-test-key")).rejects.toThrow("freeai: model list is not an object with a data array");
  });
});
