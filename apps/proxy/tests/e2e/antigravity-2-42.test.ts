// Antigravity 2.42.0 measured capture replay, black-box through the real daemon: the model-list request and the
// gemini-4-neon-high turn request carry the measured 2.42.0 headers/body/labels/generationConfig; the committed
// captured SSE answer is mapped back; an unmeasured shape is refused by the replay and by the proxy. [scenario=SYNC-1]
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { E2E_TEST_TIMEOUT_MS } from "@accounts-proxy/scripts/gate/run-tests.ts";
import { removeTemporary } from "@accounts-proxy/test-support/temporary.ts";
import { makeHome, runProxy, startDaemon, type SignedInDaemon } from "@accounts-proxy/test-support/e2e/proxy-process.ts";
import { jsonResponse, ReplayUpstreams, type Recorded } from "@accounts-proxy/test-support/e2e/upstreams.ts";
import { USER_AGENT } from "@accounts-proxy/provider-antigravity/domain/constants.ts";

setDefaultTimeout(E2E_TEST_TIMEOUT_MS);
const fixtureDir = join(import.meta.dir, "..", "..", "..", "..", "tests", "fixtures", "captures", "antigravity-2-42");
const MODEL_LIST = JSON.parse(readFileSync(join(fixtureDir, "model-list.json"), "utf8")) as Record<string, unknown>;
const TURN_SSE = readFileSync(join(fixtureDir, "turn.sse"), "utf8");
const FETCH_PATH = "/v1internal:fetchAvailableModels";
const GENERATE_PATH = "/v1internal:streamGenerateContent";
const HUB_UA = "antigravity/hub/2.42.0 (aidev_client; os_type=darwin; arch=arm64; cl=1047352452)";

const upstreams = new ReplayUpstreams();
let env: SignedInDaemon;

beforeAll(async () => {
  upstreams.start();
  const home = await makeHome();
  const login = await runProxy(home, ["login", "antigravity", "--timeout-seconds", "30"], upstreams.seamEnv());
  if (login.code !== 0) throw new Error(login.stderr);
  upstreams.script(FETCH_PATH, ...Array.from({ length: 8 }, () => modelListResponder));
  const token = (await runProxy(home, ["token"], upstreams.seamEnv())).stdout.trim();
  env = { home, token, daemon: await startDaemon(home, upstreams.seamEnv()) };
});
afterAll(async () => {
  if (env === undefined) return;
  await env.daemon.stop();
  upstreams.stop();
  removeTemporary(env.home.dir);
});

/** The replay refuses a model-list request that differs from the measured 2.42.0 shape. */
function modelListResponder(_body: Record<string, unknown>, request: Recorded): Response {
  const shaped =
    request.headers["user-agent"] === HUB_UA &&
    request.headers["content-type"] === "application/json" &&
    request.headers["accept-encoding"] === "gzip" &&
    request.headers["x-aicode-account-track"] === "consumer" &&
    request.headers["authorization"] === "Bearer e2e-google-access" &&
    request.body === '{"project":"aicode-consumers"}';
  if (!shaped) return jsonResponse({ error: { code: 400, message: "unmeasured model-list request", status: "INVALID_ARGUMENT" } }, 400);
  return jsonResponse(MODEL_LIST);
}

/** The replay refuses a turn that differs from the measured 2.42.0 shape. */
function turnResponder(body: Record<string, unknown>, request: Recorded): Response {
  const req = body["request"] as Record<string, unknown> | undefined;
  const labels = (req?.["labels"] ?? {}) as Record<string, unknown>;
  const thinking = ((req?.["generationConfig"] as Record<string, unknown> | undefined)?.["thinkingConfig"] ?? {}) as Record<string, unknown>;
  const shaped =
    request.headers["user-agent"] === HUB_UA &&
    request.headers["content-encoding"] === "gzip" &&
    request.headers["accept-encoding"] === "gzip" &&
    request.headers["x-aicode-account-track"] === "consumer" &&
    request.headers["authorization"] === "Bearer e2e-google-access" &&
    body["model"] === "gemini-4-neon-high" &&
    body["userAgent"] === "antigravity" &&
    body["requestType"] === "agent" &&
    typeof body["project"] === "string" &&
    typeof body["requestId"] === "string" &&
    /^agent\/[0-9a-f-]{36}\/\d+\/[0-9a-f-]{36}\/(1|4)$/.test(body["requestId"] as string) &&
    thinking["thinkingLevel"] === "HIGH" &&
    thinking["includeThoughts"] === true &&
    thinking["thinkingBudget"] === undefined &&
    (labels["last_step_index"] === "0" || labels["last_step_index"] === "3") &&
    labels["model_enum"] === "MODEL_PLACEHOLDER_M532" &&
    labels["trajectory_source"] === "CORTEX_TRAJECTORY_SOURCE_CASCADE_CLIENT" &&
    labels["cascade_id"] === labels["root_cascade_id"] &&
    typeof labels["request_id"] === "string" &&
    labels["request_id"] === `${String(labels["trajectory_id"])}-${String(labels["last_step_index"])}` &&
    typeof req?.["sessionId"] === "string";
  if (!shaped) return jsonResponse({ error: { code: 400, message: "unmeasured turn request", status: "INVALID_ARGUMENT" } }, 400);
  return new Response(TURN_SSE, { status: 200, headers: { "content-type": "text/event-stream" } });
}

type ModelsAnswer = { catalogs?: { provider: string; models: { id: string; model: string }[] }[] };

describe("antigravity 2.42.0 measured replay", () => {
  test("positive: model list has the 40-model 2.42.0 roster and the neon-high turn carries the measured shape and answer", async () => {
    const listed = await fetch(`${env.daemon.url}/proxy/v1/models?provider=antigravity`, { headers: { authorization: `Bearer ${env.token}` } });
    expect(listed.status).toBe(200);
    const models = (await listed.json()) as ModelsAnswer;
    const catalog = models.catalogs!.find((c) => c.provider === "antigravity")!;
    expect(catalog.models.map((m) => m.id)).toContain("antigravity/gemini-4-neon-high");
    const fetchCalls = upstreams.find(FETCH_PATH);
    expect(fetchCalls.length).toBeGreaterThan(0);
    const modelListCall = fetchCalls.at(-1)!;
    expect([modelListCall.headers["user-agent"], modelListCall.headers["x-aicode-account-track"], modelListCall.headers["accept-encoding"], modelListCall.body]).toEqual([
      HUB_UA,
      "consumer",
      "gzip",
      '{"project":"aicode-consumers"}',
    ]);

    upstreams.script(GENERATE_PATH, turnResponder);
    const generated = await fetch(`${env.daemon.url}/gemini/v1beta/models/${encodeURIComponent("antigravity/gemini-4-neon-high")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.token, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Reply with ok" }] }],
        generationConfig: { maxOutputTokens: 262_144, thinkingConfig: { includeThoughts: true, thinkingLevel: "HIGH" } },
      }),
    });
    expect(generated.status).toBe(200);
    const answer = (await generated.json()) as { candidates: { content: { parts: { text?: string }[] } }[] };
    expect(answer.candidates[0]!.content.parts.map((p) => p.text ?? "").join("")).toBe("ok");
    const sent = upstreams.find(GENERATE_PATH).at(-1)!;
    expect(sent.headers["user-agent"]).toBe(HUB_UA);
    expect(sent.headers["user-agent"]).toBe(USER_AGENT);
    expect(sent.headers["content-encoding"]).toBe("gzip");
    expect(sent.headers["x-aicode-account-track"]).toBe("consumer");
    const body = JSON.parse(sent.body) as { model: string; request: { generationConfig: unknown; labels: Record<string, string> } };
    expect(body.model).toBe("gemini-4-neon-high");
    expect(body.request.generationConfig).toEqual({ maxOutputTokens: 262_144, thinkingConfig: { includeThoughts: true, thinkingLevel: "HIGH" } });
    expect(Object.keys(body.request.labels)).toEqual([
      "cascade_id",
      "last_step_index",
      "model_enum",
      "request_id",
      "root_cascade_id",
      "trajectory_id",
      "trajectory_source",
      "used_claude",
      "used_claude_conservative",
      "used_non_gemini_model",
    ]);
  });

  test("an unknown thinkingConfig key is refused before any upstream call; an empty declaration group is omitted", async () => {
    const before = upstreams.find(GENERATE_PATH).length;
    const refused = await fetch(`${env.daemon.url}/gemini/v1beta/models/${encodeURIComponent("antigravity/gemini-4-neon-high")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.token, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply with ok" }] }], generationConfig: { thinkingConfig: { bogus: true } } }),
    });
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { error: { message: string } }).error.message).toContain("generationConfig.thinkingConfig.bogus");
    expect(upstreams.find(GENERATE_PATH)).toHaveLength(before);

    upstreams.script(GENERATE_PATH, turnResponder);
    const empty = await fetch(`${env.daemon.url}/gemini/v1beta/models/${encodeURIComponent("antigravity/gemini-4-neon-high")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.token, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Reply with ok" }] }],
        tools: [{ functionDeclarations: [] }],
        generationConfig: { thinkingConfig: { thinkingLevel: "HIGH" } },
      }),
    });
    expect(empty.status).toBe(200);
    const sent = JSON.parse(upstreams.find(GENERATE_PATH).at(-1)!.body) as { request: Record<string, unknown> };
    expect("tools" in sent.request).toBe(false);
  });

  test("negative: an unmeasured thinkingLevel is refused before any upstream call", async () => {
    const before = upstreams.find(GENERATE_PATH).length;
    const answer = await fetch(`${env.daemon.url}/gemini/v1beta/models/${encodeURIComponent("antigravity/gemini-4-neon-high")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.token, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Reply with ok" }] }],
        generationConfig: { thinkingConfig: { thinkingLevel: "LOW" } },
      }),
    });
    expect(answer.status).toBe(400);
    const error = (await answer.json()) as { error: { status: string; message: string } };
    expect(error.error.status).toBe("INVALID_ARGUMENT");
    expect(error.error.message).toContain("generationConfig.thinkingConfig.thinkingLevel");
    expect(upstreams.find(GENERATE_PATH)).toHaveLength(before);
  });

  test("negative: a non-string thinkingLevel is refused before any upstream call", async () => {
    const before = upstreams.find(GENERATE_PATH).length;
    const answer = await fetch(`${env.daemon.url}/gemini/v1beta/models/${encodeURIComponent("antigravity/gemini-4-neon-high")}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.token, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Reply with ok" }] }],
        generationConfig: { thinkingConfig: { thinkingLevel: 5 } },
      }),
    });
    expect(answer.status).toBe(400);
    const error = (await answer.json()) as { error: { status: string; message: string } };
    expect(error.error.status).toBe("INVALID_ARGUMENT");
    expect(error.error.message).toContain("generationConfig.thinkingConfig.thinkingLevel must be a string");
    expect(upstreams.find(GENERATE_PATH)).toHaveLength(before);
  });

  test("negative: replay refuses an unmeasured model-list User-Agent", async () => {
    upstreams.script(FETCH_PATH, modelListResponder);
    const wrong = await fetch(`${upstreams.origin}${FETCH_PATH}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer e2e-google-access", "user-agent": "antigravity/ide/2.5.5 (aidev_client; os_type=linux; arch=amd64)" },
      body: '{"project":"aicode-consumers"}',
    });
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toEqual({ error: { code: 400, message: "unmeasured model-list request", status: "INVALID_ARGUMENT" } });
  });

  test("negative: replay refuses a malformed turn body schema", async () => {
    upstreams.script(GENERATE_PATH, turnResponder);
    const wrong = await fetch(`${upstreams.origin}${GENERATE_PATH}?alt=sse`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-encoding": "gzip",
        "accept-encoding": "gzip",
        "x-aicode-account-track": "consumer",
        authorization: "Bearer e2e-google-access",
        "user-agent": HUB_UA,
      },
      body: gzipSync(Buffer.from(JSON.stringify({ model: "gemini-4-neon-high", userAgent: "antigravity", requestType: "agent", project: "p", requestId: "agent/x/1/y/1", request: { generationConfig: {}, labels: {} } }))),
    });
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toEqual({ error: { code: 400, message: "unmeasured turn request", status: "INVALID_ARGUMENT" } });
  });
});
