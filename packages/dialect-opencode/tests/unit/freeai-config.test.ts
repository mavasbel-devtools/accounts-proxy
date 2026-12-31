// FreeAI in the opencode configuration codec: one ap-freeai provider on the proxy's OpenAI-compatible route, models
// and limits from the catalog, and omission of an unavailable or empty FreeAI catalog.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DetailedCatalog, DetailedModel } from "@accounts-proxy/core/domain/model-details.ts";
import { OpencodeConfigCodec } from "@accounts-proxy/dialect-opencode/adapters/inbound/opencode-config-codec.ts";
import { OPENAI_COMPATIBLE_PACKAGE } from "@accounts-proxy/dialect-opencode/adapters/inbound/opencode-variants.ts";
import { validate } from "@accounts-proxy/test-support/json-schema.ts";

const schema = JSON.parse(readFileSync(join(import.meta.dir, "..", "..", "..", "..", "docs", "reference", "specs", "opencode-config-schema.json"), "utf8")) as Record<string, unknown>;
const AT = { origin: "http://127.0.0.1:4141", tokenCommand: ["/usr/bin/bun", "/app/cli.ts", "token"] };
const codec = new OpencodeConfigCodec();

const model = (id: string, over: Partial<DetailedModel> = {}): DetailedModel => ({
  id: `freeai/${id}`,
  provider: "freeai",
  model: id,
  name: id,
  formats: ["openai-chat"],
  contextWindow: 128000,
  sources: {},
  ...over,
});
const catalog = (models: DetailedModel[], over: Partial<DetailedCatalog> = {}): DetailedCatalog => ({ provider: "freeai", source: "live", models, ...over });
const builtin = () => [model("auto/coding:free"), model("auto/chat:free"), model("auto/reasoning:free")];

type Provider = { name: string; settings: Record<string, string>; headers?: unknown; models: Record<string, Record<string, unknown>> };
const providersOf = (doc: Record<string, unknown>) => doc["providers"] as Record<string, Provider>;

describe("OpencodeConfigCodec.config for FreeAI", () => {
  test("one ap-freeai entry per FreeAI catalog on /openai/v1 with the FreeAI name and built-in model limits", () => {
    const doc = codec.config([catalog(builtin())], AT);
    expect(validate(schema, doc)).toEqual([]);
    const providers = providersOf(doc);
    expect(Object.keys(providers)).toEqual(["ap-freeai"]);
    const freeai = providers["ap-freeai"]!;
    expect(freeai.name).toBe("AP · FreeAI");
    expect(freeai.settings).toEqual({ apiKey: "{env:ACCOUNTS_PROXY_TOKEN}" });
    expect(freeai.headers).toBeUndefined();
    expect(Object.keys(freeai.models)).toEqual(["auto/coding:free", "auto/chat:free", "auto/reasoning:free"]);
    for (const id of ["auto/coding:free", "auto/chat:free", "auto/reasoning:free"]) {
      expect(freeai.models[id]).toEqual({
        modelID: `freeai/${id}`,
        name: id,
        package: OPENAI_COMPATIBLE_PACKAGE,
        settings: { baseURL: "http://127.0.0.1:4141/openai/v1", provider: "ap-freeai" },
        limit: { context: 128000 },
        variants: [],
      });
    }
  });

  test("model ids and limits follow the catalog, including output and media fields from a live model", () => {
    const doc = codec.config(
      [
        catalog([
          model("auto/coding:free", {
            name: "Auto Coding",
            contextWindow: 128000,
            maxOutputTokens: 16000,
            input: ["text", "image"],
            toolCall: true,
            reasoning: false,
            sources: { name: "provider:freeai", contextWindow: "provider:freeai" },
          }),
        ]),
      ],
      AT,
    );
    expect(validate(schema, doc)).toEqual([]);
    const entry = providersOf(doc)["ap-freeai"]!.models["auto/coding:free"]!;
    expect(entry).toEqual({
      modelID: "freeai/auto/coding:free",
      name: "Auto Coding",
      package: OPENAI_COMPATIBLE_PACKAGE,
      settings: { baseURL: "http://127.0.0.1:4141/openai/v1", provider: "ap-freeai" },
      capabilities: { tools: true, input: ["text", "image"] },
      limit: { context: 128000, output: 16000 },
      variants: [],
    });
  });

  test("an unavailable FreeAI catalog, an empty catalog and a model without a format omit their entries", () => {
    const unavailable = codec.config([catalog([], { source: "unavailable", error: { code: "provider_auth_required", message: "x" } })], AT);
    expect(validate(schema, unavailable)).toEqual([]);
    expect(Object.keys(providersOf(unavailable))).toEqual([]);
    const empty = codec.config([catalog([])], AT);
    expect(Object.keys(providersOf(empty))).toEqual(["ap-freeai"]);
    expect(providersOf(empty)["ap-freeai"]!.models).toEqual({});
    const unformatted = codec.config([catalog([model("no-format", { formats: [] })])], AT);
    expect(providersOf(unformatted)["ap-freeai"]!.models).toEqual({});
  });
});
