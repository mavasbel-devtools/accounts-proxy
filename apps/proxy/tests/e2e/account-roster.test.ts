// E2E: the shared Google account through the real CLI and daemon composition root, with a real temporary home and
// replay upstreams. `relay-agy` administers the antigravity pool and both provider catalogs refetch on account switch.
import { afterAll, afterEach, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { E2E_TEST_TIMEOUT_MS } from "@accounts-proxy/scripts/gate/run-tests.ts";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { removeTemporary } from "@accounts-proxy/test-support/temporary.ts";
import {
  accountsFile,
  loggedEventually,
  makeHome,
  readPool,
  runProxy,
  startDaemon,
  startFetchesEnded,
  writePool,
  type Daemon,
  type Home,
} from "@accounts-proxy/test-support/e2e/proxy-process.ts";
import { MODEL_LIST_USER_AGENT, USER_AGENT } from "@accounts-proxy/provider-antigravity/domain/constants.ts";
import { jsonResponse, ReplayUpstreams, type Recorded, type Responder } from "@accounts-proxy/test-support/e2e/upstreams.ts";

setDefaultTimeout(E2E_TEST_TIMEOUT_MS);

const ROSTER_YAML = "providers:\n  antigravity: {enabled: true, acknowledgeTermsRisk: true}\n  relay-agy: {enabled: true, acknowledgeTermsRisk: true}\n";
const FETCH_PATH = "/v1internal:fetchAvailableModels";
const GENERATE_PATH = "/v1internal:streamGenerateContent";
const TARGET_MODELS = ["gemini-4-neon-low", "gemini-helium-high", "gemini-pro-orchestrator"] as const;
const A_MODELS = ["a-alpha", ...TARGET_MODELS, "gemini-3.6-flash-low"] as const;
const B_MODELS = ["b-gamma", ...TARGET_MODELS] as const;
const MODEL_LIST_REFUSAL = { error: "model list requires the measured agy CLI User-Agent" };

const upstreams = new ReplayUpstreams();
beforeAll(() => void upstreams.start());
afterAll(() => upstreams.stop());

let home: Home | undefined;
let daemon: Daemon | undefined;
afterEach(async () => {
  upstreams.reset();
  if (daemon !== undefined) {
    await daemon.stop();
    daemon = undefined;
  }
  if (home !== undefined) {
    removeTemporary(home.dir);
    home = undefined;
  }
});

const run = (argv: string[], env: Record<string, string> = {}) => runProxy(home!, argv, { ...upstreams.seamEnv(), ...env });

type StoredAccount = { provider: string; id: string; label: string; needsLogin?: string; data: Record<string, unknown> };

function account(id: string, label: string, token: string, needsLogin?: string): StoredAccount {
  return {
    provider: "antigravity",
    id,
    label,
    data: {
      email: id,
      tokens: { accessToken: token, refreshToken: `refresh-${id}`, expiresAt: 9_000_000_000_000 },
      projectIds: ["proj-1"],
      activeProjectId: "proj-1",
    },
    ...(needsLogin !== undefined ? { needsLogin } : {}),
  };
}

function rosterResponse(models: readonly string[]): Response {
  return jsonResponse({
    models: Object.fromEntries(
      models.map((id, index) => [
        id,
        { displayName: `Model ${id}`, maxTokens: 1_000, maxOutputTokens: 100, supportsThinking: true, thinkingBudget: 500, model: `MODEL_PLACEHOLDER_${index}` },
      ]),
    ),
  });
}

// Every scripted model-list answer only happens for the measured agy CLI User-Agent; any other value is refused, so a
// wrong proxy header fails the positive assertions instead of silently receiving a roster.
const requireModelListAgent = (respond: Responder): Responder => (body, request) =>
  request.headers["user-agent"] === MODEL_LIST_USER_AGENT ? respond(body, request) : jsonResponse(MODEL_LIST_REFUSAL, 400);

const rosterForToken: Responder = requireModelListAgent((_body, request) => {
  const auth = request.headers["authorization"];
  if (auth === "Bearer token-a") return rosterResponse(A_MODELS);
  if (auth === "Bearer token-b") return rosterResponse(B_MODELS);
  return jsonResponse({ error: `unexpected authorization ${String(auth)}` }, 401);
});

function expectModelListCalls(calls: readonly Recorded[]): void {
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.map((r) => r.headers["user-agent"])).toEqual(calls.map(() => MODEL_LIST_USER_AGENT));
  expect(calls.map((r) => r.body)).toEqual(calls.map(() => '{"project":"aicode-consumers"}'));
  expect(calls.map((r) => r.headers["x-aicode-account-track"])).toEqual(calls.map(() => "consumer"));
  expect(calls.map((r) => r.headers["accept-encoding"])).toEqual(calls.map(() => "gzip"));
}

const queueRosters = (count: number) => upstreams.script(FETCH_PATH, ...Array.from({ length: count }, () => rosterForToken));

type CatalogAnswer = {
  provider: string;
  source: string;
  models: { id: string; model: string }[];
  error?: { code: string; message: string };
};
type ModelsAnswer = { catalogs?: CatalogAnswer[]; error?: { code: string; message: string } };

async function models(d: Daemon, token: string, provider: string, refresh = false): Promise<{ status: number; body: ModelsAnswer }> {
  const query = `/proxy/v1/models${refresh ? "/refresh" : ""}?provider=${provider}`;
  const response = await fetch(`${d.url}${query}`, { method: refresh ? "POST" : "GET", headers: { authorization: `Bearer ${token}` } });
  return { status: response.status, body: (await response.json()) as ModelsAnswer };
}

describe("shared account commands for relay-agy", () => {
  test("list relay-agy shows the antigravity pool exactly as list antigravity, with active mark, label and needs-login marker", async () => {
    home = await makeHome(ROSTER_YAML);
    writePool(home, "antigravity", {
      accounts: [account("a@example", "Alpha", "token-a"), account("b@example", "Beta", "token-b"), account("c@example", "c@example", "token-c", "grant rejected")],
      activeId: "a@example",
    });
    const relay = await run(["account", "list", "relay-agy"]);
    const antigravity = await run(["account", "list", "antigravity"]);
    expect([relay.code, relay.stderr]).toEqual([0, ""]);
    expect([antigravity.code, antigravity.stderr]).toEqual([0, ""]);
    expect(relay.stdout).toBe("* a@example  (Alpha)\n  b@example  (Beta)\n  c@example  [needs login: grant rejected]\n");
    expect(relay.stdout).toBe(antigravity.stdout);
    expect(readPool(home, "relay-agy")).toBeUndefined();
    expect(readPool(home, "antigravity")?.activeId).toBe("a@example");
  });

  test("use relay-agy switches the antigravity activeId, preserves account data, and an unknown id exits 1 without writing", async () => {
    home = await makeHome(ROSTER_YAML);
    const a = account("a@example", "Alpha", "token-a");
    const b = account("b@example", "Beta", "token-b");
    writePool(home, "antigravity", { accounts: [a, b], activeId: a.id });
    const use = await run(["account", "use", "relay-agy", "b@example"]);
    expect([use.code, use.stdout, use.stderr]).toEqual([0, "active relay-agy account: b@example\n", ""]);
    const afterUse = readPool(home, "antigravity");
    expect(afterUse?.activeId).toBe("b@example");
    expect(afterUse?.accounts).toEqual([a, b]);
    expect(readPool(home, "relay-agy")).toBeUndefined();
    expect((await run(["account", "list", "antigravity"])).stdout).toBe("  a@example  (Alpha)\n* b@example  (Beta)\n");

    const bytesBefore = readFileSync(accountsFile(home), "utf8");
    const unknown = await run(["account", "use", "relay-agy", "missing@example"]);
    expect([unknown.code, unknown.stdout, unknown.stderr]).toEqual([1, "", 'error: no relay-agy account "missing@example"\n']);
    expect(readFileSync(accountsFile(home), "utf8")).toBe(bytesBefore);
    expect(readPool(home, "antigravity")?.activeId).toBe("b@example");
  });

  test("remove relay-agy deletes from the antigravity pool: inactive keeps active, active leaves none, last leaves no pool, unknown exits 1", async () => {
    home = await makeHome(ROSTER_YAML);
    const a = account("a@example", "Alpha", "token-a");
    const b = account("b@example", "Beta", "token-b");
    const c = account("c@example", "c@example", "token-c");
    writePool(home, "antigravity", { accounts: [a, b, c], activeId: a.id });

    const inactive = await run(["account", "remove", "relay-agy", "b@example"]);
    expect([inactive.code, inactive.stdout, inactive.stderr]).toEqual([0, "removed relay-agy account: b@example\n", ""]);
    expect(readPool(home, "antigravity")).toEqual({ accounts: [a, c], activeId: "a@example" });

    const active = await run(["account", "remove", "relay-agy", "a@example"]);
    expect([active.code, active.stdout, active.stderr]).toEqual([
      0,
      "removed relay-agy account: a@example\nno active relay-agy account; run: bun run proxy account use relay-agy <account-id>\n",
      "",
    ]);
    expect(readPool(home, "antigravity")).toEqual({ accounts: [c] });
    expect(readPool(home, "relay-agy")).toBeUndefined();

    const bytesBefore = readFileSync(accountsFile(home), "utf8");
    const unknown = await run(["account", "remove", "relay-agy", "missing@example"]);
    expect([unknown.code, unknown.stdout, unknown.stderr]).toEqual([1, "", 'error: no relay-agy account "missing@example"\n']);
    expect(readFileSync(accountsFile(home), "utf8")).toBe(bytesBefore);

    const last = await run(["account", "remove", "relay-agy", "c@example"]);
    expect([last.code, last.stdout, last.stderr]).toEqual([
      0,
      "removed relay-agy account: c@example\nno relay-agy accounts left; run: bun run proxy login relay-agy\n",
      "",
    ]);
    expect(readPool(home, "antigravity")).toBeUndefined();
    expect((await run(["account", "list", "relay-agy"])).stdout).toBe("no relay-agy accounts; run: bun run proxy login relay-agy\n");
  });

  test("login relay-agy still fails as provider-disabled and writes no account", async () => {
    home = await makeHome(ROSTER_YAML);
    const login = await run(["login", "relay-agy"]);
    expect([login.code, login.stdout, login.stderr]).toEqual([1, "", "error: relay-agy is disabled; enable it with acknowledgeTermsRisk: true in proxy.yaml\n"]);
    expect(existsSync(accountsFile(home))).toBe(false);
    expect(readPool(home, "antigravity")).toBeUndefined();
  });
});

describe("active-account roster refresh through the daemon", () => {
  test("switching relay-agy active account refetches both antigravity and relay-agy catalogs; no active, malformed and failed answers are bounded", async () => {
    home = await makeHome(ROSTER_YAML);
    const a = account("a@example", "Alpha", "token-a");
    const b = account("b@example", "Beta", "token-b");
    writePool(home, "antigravity", { accounts: [a, b], activeId: a.id });

    queueRosters(2);
    daemon = await startDaemon(home, upstreams.seamEnv());
    await startFetchesEnded(home);
    const token = (await run(["token"])).stdout.trim();
    expect(token.length).toBeGreaterThan(0);
    const warmCalls = upstreams.find(FETCH_PATH);
    expect(warmCalls.map((r) => r.headers["authorization"])).toEqual(["Bearer token-a", "Bearer token-a"]);
    expectModelListCalls(warmCalls);

    const antigravityA = await models(daemon, token, "antigravity");
    const relayA = await models(daemon, token, "relay-agy");
    expect([antigravityA.status, relayA.status]).toEqual([200, 200]);
    expect(antigravityA.body.catalogs).toHaveLength(1);
    expect(relayA.body.catalogs).toHaveLength(1);
    expect(antigravityA.body.catalogs![0]).toMatchObject({ provider: "antigravity", source: "live" });
    expect(relayA.body.catalogs![0]).toMatchObject({ provider: "relay-agy", source: "live" });
    expect(antigravityA.body.catalogs![0]!.models.map((m) => m.id)).toEqual(A_MODELS.map((m) => `antigravity/${m}`));
    expect(relayA.body.catalogs![0]!.models.map((m) => m.id)).toEqual(A_MODELS.map((m) => `relay-agy/${m}`));
    for (const target of TARGET_MODELS) {
      expect(antigravityA.body.catalogs![0]!.models.map((m) => m.id)).toContain(`antigravity/${target}`);
      expect(relayA.body.catalogs![0]!.models.map((m) => m.id)).toContain(`relay-agy/${target}`);
    }
    expect(upstreams.find(FETCH_PATH)).toHaveLength(2);

    queueRosters(2);
    const use = await run(["account", "use", "relay-agy", "b@example"]);
    expect([use.code, use.stdout, use.stderr]).toEqual([0, "active relay-agy account: b@example\n", ""]);
    expect(readPool(home, "antigravity")?.activeId).toBe("b@example");

    const antigravityB = await models(daemon, token, "antigravity");
    const relayB = await models(daemon, token, "relay-agy");
    expect([antigravityB.status, relayB.status]).toEqual([200, 200]);
    expect(antigravityB.body.catalogs![0]).toMatchObject({ provider: "antigravity", source: "live" });
    expect(relayB.body.catalogs![0]).toMatchObject({ provider: "relay-agy", source: "live" });
    expect(antigravityB.body.catalogs![0]!.models.map((m) => m.id)).toEqual(B_MODELS.map((m) => `antigravity/${m}`));
    expect(relayB.body.catalogs![0]!.models.map((m) => m.id)).toEqual(B_MODELS.map((m) => `relay-agy/${m}`));
    for (const target of TARGET_MODELS) {
      expect(antigravityB.body.catalogs![0]!.models.map((m) => m.id)).toContain(`antigravity/${target}`);
      expect(relayB.body.catalogs![0]!.models.map((m) => m.id)).toContain(`relay-agy/${target}`);
    }
    expect(antigravityB.body.catalogs![0]!.models.some((m) => m.model.startsWith("a-"))).toBe(false);
    expect(relayB.body.catalogs![0]!.models.some((m) => m.model.startsWith("a-"))).toBe(false);
    const switchCalls = upstreams.find(FETCH_PATH);
    expect(switchCalls).toHaveLength(4);
    expect(switchCalls.slice(2).map((r) => r.headers["authorization"])).toEqual(["Bearer token-b", "Bearer token-b"]);
    expectModelListCalls(switchCalls);
    const antigravityState = JSON.parse(readFileSync(join(home.dir, "state", "antigravity", "model-catalog.json"), "utf8")) as { account: string; descriptors: { wireId: string }[] };
    const relayState = JSON.parse(readFileSync(join(home.dir, "state", "relay-agy", "model-catalog.json"), "utf8")) as { account: string; descriptors: { wireId: string }[] };
    expect(antigravityState.account).toBe("b@example");
    expect(relayState.account).toBe("b@example");
    expect(antigravityState.descriptors.map((d) => d.wireId)).toEqual([...B_MODELS]);
    expect(relayState.descriptors.map((d) => d.wireId)).toEqual([...B_MODELS]);

    // Remove the active account through relay-agy while the daemon runs: no active account is chosen automatically.
    const removed = await run(["account", "remove", "relay-agy", "b@example"]);
    expect([removed.code, removed.stdout, removed.stderr]).toEqual([
      0,
      "removed relay-agy account: b@example\nno active relay-agy account; run: bun run proxy account use relay-agy <account-id>\n",
      "",
    ]);
    expect(readPool(home, "antigravity")).toEqual({ accounts: [a] });
    const noActiveAntigravity = await models(daemon, token, "antigravity");
    const noActiveRelay = await models(daemon, token, "relay-agy");
    expect([noActiveAntigravity.status, noActiveRelay.status]).toEqual([401, 401]);
    expect(noActiveAntigravity.body).toEqual({
      error: { code: "provider_auth_required", message: "antigravity: no active account; run `accounts-proxy login antigravity`" },
    });
    expect(noActiveRelay.body).toEqual({
      error: {
        code: "provider_auth_required",
        message: "relay-agy: no active Google account; run `accounts-proxy login antigravity`; run `accounts-proxy login relay-agy`",
      },
    });
    expect(upstreams.find(FETCH_PATH)).toHaveLength(4);

    // Restore a, then a malformed upstream answer yields an empty live roster, never the old b roster; the next valid
    // answer works. A failed refresh keeps the list already kept.
    const restored = await run(["account", "use", "relay-agy", "a@example"]);
    expect([restored.code, restored.stdout, restored.stderr]).toEqual([0, "active relay-agy account: a@example\n", ""]);
    upstreams.script(FETCH_PATH, requireModelListAgent(() => new Response("not json", { status: 200 })));
    const malformed = await models(daemon, token, "antigravity", true);
    expect(malformed.status).toBe(200);
    expect(malformed.body.catalogs).toHaveLength(1);
    expect(malformed.body.catalogs![0]).toMatchObject({ provider: "antigravity", source: "live", models: [] });

    upstreams.script(FETCH_PATH, requireModelListAgent(() => rosterResponse(A_MODELS)));
    const valid = await models(daemon, token, "antigravity", true);
    expect(valid.status).toBe(200);
    expect(valid.body.catalogs![0]).toMatchObject({ provider: "antigravity", source: "live" });
    expect(valid.body.catalogs![0]!.models.map((m) => m.id)).toEqual(A_MODELS.map((m) => `antigravity/${m}`));

    upstreams.script(FETCH_PATH, requireModelListAgent(() => jsonResponse({ error: "upstream unavailable" }, 500)));
    const failed = await models(daemon, token, "antigravity", true);
    expect(failed.status).toBe(200);
    expect(failed.body.catalogs![0]).toMatchObject({ provider: "antigravity" });
    expect(failed.body.catalogs![0]!.models.map((m) => m.id)).toEqual(A_MODELS.map((m) => `antigravity/${m}`));
    expect(await loggedEventually(home, "antigravity: model list refresh → failed")).toContain("the list fetched");
    expectModelListCalls(upstreams.find(FETCH_PATH));
  });

  test("generation through the daemon keeps the pinned IDE User-Agent while model-list calls carry the measured CLI User-Agent", async () => {
    home = await makeHome(ROSTER_YAML);
    const a = account("a@example", "Alpha", "token-a");
    writePool(home, "antigravity", { accounts: [a], activeId: a.id });
    const fetchStart = upstreams.find(FETCH_PATH).length;
    const generateStart = upstreams.find(GENERATE_PATH).length;
    queueRosters(2);
    daemon = await startDaemon(home, upstreams.seamEnv());
    await startFetchesEnded(home);
    const token = (await run(["token"])).stdout.trim();

    const warmCalls = upstreams.find(FETCH_PATH).slice(fetchStart);
    expect(warmCalls).toHaveLength(2);
    expect(warmCalls.map((r) => r.headers["authorization"])).toEqual(["Bearer token-a", "Bearer token-a"]);
    expectModelListCalls(warmCalls);

    const generated = await fetch(
      `${daemon.url}/gemini/v1beta/models/${encodeURIComponent("antigravity/gemini-3.6-flash-low")}:generateContent`,
      { method: "POST", headers: { "x-goog-api-key": token, "content-type": "application/json" }, body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }) },
    );
    expect(generated.status).toBe(200);
    const generateCalls = upstreams.find(GENERATE_PATH).slice(generateStart);
    expect(generateCalls).toHaveLength(1);
    expect(generateCalls[0]!.headers["user-agent"]).toBe(USER_AGENT);
    expect(generateCalls[0]!.headers["content-encoding"]).toBe("gzip");
    expect(generateCalls[0]!.headers["x-aicode-account-track"]).toBe("consumer");
    expect(generateCalls[0]!.headers["authorization"]).toBe("Bearer token-a");
  });

  test("replay model-list responder serves the expanded roster only for the exact measured 2.42.0 User-Agent", async () => {
    upstreams.script(FETCH_PATH, rosterForToken, rosterForToken);
    const call = (userAgent: string) =>
      fetch(`${upstreams.origin}${FETCH_PATH}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer token-a", "user-agent": userAgent },
        body: "{}",
      });
    const wrong = await call("antigravity/cli/1.6.3 (aidev_client; os_type=linux; arch=amd64; cl=1050865876; auth_method=consumer)");
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toEqual(MODEL_LIST_REFUSAL);
    const exact = await call(MODEL_LIST_USER_AGENT);
    expect(exact.status).toBe(200);
    const body = (await exact.json()) as { models: Record<string, unknown> };
    expect(Object.keys(body.models)).toEqual([...A_MODELS]);
  });
});
