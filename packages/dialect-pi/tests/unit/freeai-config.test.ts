// FreeAI in the pi models.json codec: one ap-freeai provider with openai-completions on /openai/v1, model ids and
// limits from the catalog, no reasoning on the built-in models and omission of an unavailable or empty catalog.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DetailedCatalog, DetailedModel } from "@accounts-proxy/core/domain/model-details.ts";
import { PiConfigCodec } from "@accounts-proxy/dialect-pi/adapters/inbound/pi-config-codec.ts";
import { validate } from "@accounts-proxy/test-support/json-schema.ts";

const schema = JSON.parse(readFileSync(join(import.meta.dir, "..", "..", "..", "..", "docs", "reference", "specs", "pi-models-schema.json"), "utf8")) as Record<string, unknown>;
const AT = { origin: "http://127.0.0.1:4141", tokenCommand: ["/usr/bin/bun", "/app/cli.ts", "token"] };
const codec = new PiConfigCodec();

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

type Provider = { name: string; apiKey: string; api?: string; baseUrl?: string; headers?: unknown; models: Record<string, unknown>[] };
const providersOf = (doc: Record<string, unknown>) => doc["providers"] as Record<string, Provider>;
const byId = (models: Record<string, unknown>[], id: string) => models.find((m) => m["id"] === id)!;

describe("PiConfigCodec.config for FreeAI", () => {
  test("one ap-freeai entry per FreeAI catalog with openai-completions on /openai/v1 and built-in model limits", () => {
    const doc = codec.config([catalog(builtin())], AT);
    expect(validate(schema, doc)).toEqual([]);
    const providers = providersOf(doc);
    expect(Object.keys(providers)).toEqual(["ap-freeai"]);
    const freeai = providers["ap-freeai"]!;
    expect(freeai.name).toBe("AP · FreeAI");
    expect(freeai.apiKey).toBe("$ACCOUNTS_PROXY_TOKEN");
    expect(freeai).not.toHaveProperty("api");
    expect(freeai).not.toHaveProperty("baseUrl");
    expect(freeai).not.toHaveProperty("headers");
    expect(freeai.models.map((m) => m["id"])).toEqual(["freeai/auto/coding:free", "freeai/auto/chat:free", "freeai/auto/reasoning:free"]);
    for (const id of ["auto/coding:free", "auto/chat:free", "auto/reasoning:free"]) {
      expect(byId(freeai.models, `freeai/${id}`)).toEqual({
        id: `freeai/${id}`,
        name: id,
        api: "openai-completions",
        baseUrl: "http://127.0.0.1:4141/openai/v1",
        contextWindow: 128000,
        reasoning: false,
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
    expect(byId(providersOf(doc)["ap-freeai"]!.models, "freeai/auto/coding:free")).toEqual({
      id: "freeai/auto/coding:free",
      name: "Auto Coding",
      api: "openai-completions",
      baseUrl: "http://127.0.0.1:4141/openai/v1",
      input: ["text", "image"],
      contextWindow: 128000,
      maxTokens: 16000,
      reasoning: false,
    });
  });

  test("an unavailable FreeAI catalog, an empty catalog and a model without a format omit their entries", () => {
    const unavailable = codec.config([catalog([], { source: "unavailable", error: { code: "provider_auth_required", message: "x" } })], AT);
    expect(validate(schema, unavailable)).toEqual([]);
    expect(Object.keys(providersOf(unavailable))).toEqual([]);
    const empty = codec.config([catalog([])], AT);
    expect(Object.keys(providersOf(empty))).toEqual(["ap-freeai"]);
    expect(providersOf(empty)["ap-freeai"]!.models).toEqual([]);
    const unformatted = codec.config([catalog([model("no-format", { formats: [] })])], AT);
    expect(providersOf(unformatted)["ap-freeai"]!.models).toEqual([]);
  });
});
