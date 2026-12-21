// E2E: the pi config codec runs in a real child process under the e2e coverage preload, over the full provider
// and format matrix (gateway compatibility per API, unavailable catalogs, format-less models and omitted fields).
import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../../..");
const pkgRoot = resolve(import.meta.dir, "../..");
const preload = resolve(root, "scripts/gate/e2e-coverage-preload.ts");
const CHILD = `
import { PiConfigCodec } from "@accounts-proxy/dialect-pi/adapters/inbound/pi-config-codec.ts";
const at = { origin: "http://127.0.0.1:4141", tokenCommand: ["/usr/bin/bun", "/app/cli.ts", "token"] };
const m = (provider, id, over = {}) => ({ id: provider + "/" + id, provider, model: id, name: id, formats: [], sources: {}, ...over });
const c = (provider, models, source = "live") => ({ provider, source, models });
const doc = new PiConfigCodec().config([
  c("openrouter", [
    m("openrouter", "anthropic/claude", { formats: ["anthropic-messages"] }),
    m("openrouter", "openai/gpt", { formats: ["openai-responses"] }),
    m("openrouter", "gemini/only", { formats: ["gemini"] }),
    m("openrouter", "no-format", { formats: [] }),
    m("openrouter", "anthropic/claude-chat", { formats: ["openai-chat"] }),
    m("openrouter", "openai/gpt-chat", { formats: ["openai-chat"] }),
    m("openrouter", "plain-chat", { formats: ["openai-chat"], input: ["text"], contextWindow: 1000, maxOutputTokens: 100 }),
    m("openrouter", "audio-only", { formats: ["openai-chat"], input: ["audio"] }),
  ]),
  c("relay-agy", [
    m("relay-agy", "relay-anthropic", { formats: ["anthropic-messages"] }),
    m("relay-agy", "relay-chat", { formats: ["openai-chat"] }),
    m("relay-agy", "relay-responses", { formats: ["openai-responses"] }),
    m("relay-agy", "relay-gemini", { formats: ["gemini"] }),
  ]),
  c("claude", [m("claude", "missing", { formats: ["anthropic-messages"] })], "unavailable"),
], at);
console.log(JSON.stringify(doc));
`;

describe("pi config codec over the full matrix", () => {
  test("gateway compatibility for each API, format-less models and optional fields", async () => {
    const child = Bun.spawn([process.execPath, "--preload", preload, "-e", CHILD], { cwd: pkgRoot, env: process.env, stdout: "pipe", stderr: "pipe" });
    const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    expect(stderr).toBe("");
    expect(exit).toBe(0);
    const providers = (JSON.parse(stdout) as { providers: Record<string, { models: { id: string; [k: string]: unknown }[] }> }).providers;
    expect(providers["ap-claude"]).toBeUndefined();
    const relay = providers["ap-relay-agy"]!.models;
    expect(relay.map((m) => [m.id, m["api"], m["baseUrl"]])).toEqual([
      ["relay-agy/relay-anthropic", "anthropic-messages", "http://127.0.0.1:4141/anthropic"],
      ["relay-agy/relay-chat", "openai-completions", "http://127.0.0.1:4141/openai/v1"],
      ["relay-agy/relay-responses", "openai-responses", "http://127.0.0.1:4141/openai/v1"],
      ["relay-agy/relay-gemini", "google-generative-ai", "http://127.0.0.1:4141/gemini/v1beta"],
    ]);
    for (const model of relay) {
      expect(model["reasoning"]).toBe(false);
      expect(model["thinkingLevelMap"]).toBeUndefined();
      expect(model["compat"]).toBeUndefined();
    }
    expect(providers["ap-openrouter"]!.models.map((m) => m.id)).toEqual([
      "openrouter/anthropic/claude",
      "openrouter/openai/gpt",
      "openrouter/gemini/only",
      "openrouter/anthropic/claude-chat",
      "openrouter/openai/gpt-chat",
      "openrouter/plain-chat",
      "openrouter/audio-only",
    ]);
    expect(providers["ap-openrouter"]!.models[0]!.compat).toEqual({ sendSessionAffinityHeaders: true, sessionAffinityFormat: "openrouter" });
    expect(providers["ap-openrouter"]!.models[1]!.compat).toEqual({ sessionAffinityFormat: "openrouter" });
    expect(providers["ap-openrouter"]!.models[2]!.compat).toBeUndefined();
    expect(providers["ap-openrouter"]!.models[3]!.compat).toEqual({ thinkingFormat: "openrouter", sendSessionAffinityHeaders: true, sessionAffinityFormat: "openrouter", cacheControlFormat: "anthropic" });
    expect(providers["ap-openrouter"]!.models[4]!.compat).toEqual({ thinkingFormat: "openrouter", sendSessionAffinityHeaders: true, sessionAffinityFormat: "openrouter" });
    expect(providers["ap-openrouter"]!.models[5]!.compat).toEqual({ thinkingFormat: "openrouter", sendSessionAffinityHeaders: true, sessionAffinityFormat: "openrouter", supportsDeveloperRole: false });
    expect(providers["ap-openrouter"]!.models[5]).toMatchObject({ input: ["text"], contextWindow: 1000, maxTokens: 100 });
    expect(providers["ap-openrouter"]!.models[6]!.input).toBeUndefined();
    expect(providers["ap-openrouter"]!.models[0]!.input).toBeUndefined();
    expect(providers["ap-openrouter"]!.models[0]!.contextWindow).toBeUndefined();
  });
});
