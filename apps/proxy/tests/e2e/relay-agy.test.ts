// E2E: the relay-agy picker journey and the disabled-provider companion through the real composition root
// (apps/proxy/src/main/cli.ts) and the hermetic replay server. The full relay-agy suite now lives in the provider's
// own workspace (packages/provider-relay-agy/tests/e2e/relay-agy.test.ts) so the mutation runner's e2e tier owns it;
// this file keeps the two picker journeys and the disabled companion that the app workspace still exercises.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { removeTemporary } from "@accounts-proxy/test-support/temporary.ts";
import { makeHome, runProxy, startDaemon, startSignedInDaemon, type Home, type SignedInDaemon } from "@accounts-proxy/test-support/e2e/proxy-process.ts";
import { envelopeStream, ReplayUpstreams } from "@accounts-proxy/test-support/e2e/upstreams.ts";

setDefaultTimeout(120_000);

const GENERATE = "/v1internal:streamGenerateContent";
const upstreams = new ReplayUpstreams().start();

const RELAY_YAML = [
  "providers:",
  "  claude: {enabled: true, acknowledgeTermsRisk: true}",
  "  antigravity: {enabled: true, acknowledgeTermsRisk: true}",
  "  relay-agy: {enabled: true, acknowledgeTermsRisk: true}",
  "",
].join("\n");

let main: SignedInDaemon;
const ownedHomes: Home[] = [];

beforeAll(async () => {
  main = await startSignedInDaemon(upstreams.seamEnv(), RELAY_YAML);
});

afterAll(async () => {
  await main?.daemon.stop();
  upstreams.stop();
});

const listingOf = async (): Promise<{ provider: string; source: string; models: { model: string }[] }[]> => {
  const res = await fetch(`${main.daemon.url}/proxy/v1/models?provider=relay-agy`, { headers: { authorization: `Bearer ${main.token}` } });
  const body = (await res.json()) as { catalogs: { provider: string; source: string; models: { model: string }[] }[] };
  return body.catalogs;
};

describe("journey: picker", () => {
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
    disabled = { home, token, daemon: await startDaemon(home, upstreams.seamEnv()) };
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
    upstreams.script(GENERATE, () => envelopeStream({ candidates: [{ content: { role: "model", parts: [{ text: "hi" }] }, finishReason: "STOP" }] }));
    const control = await fetch(`${disabled.daemon.url}/gemini/v1beta/models/${encodeURIComponent("antigravity/gemini-3.6-flash-low")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": disabled.token, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
    });
    expect(control.status).toBe(200);
  });
});
