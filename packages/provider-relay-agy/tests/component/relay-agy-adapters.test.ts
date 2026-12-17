// Component tier: RelayAgyModelList + RelayAgyCatalog (own cache key, shared Google account) and RelayAgyUpstream
// (trajectory snapshot, proactive refresh, one 401 rotation, geo-gate retries). Fakes stand at the antigravity ports.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EMPTY_POOL, upsertAccount, type AccountPool } from "@accounts-proxy/core/domain/accounts.ts";
import { ProviderAuthRequiredError, UpstreamError, UpstreamUnreachableError } from "@accounts-proxy/core/domain/errors.ts";
import { OAuthSessionPort } from "@accounts-proxy/core/ports/outbound/session.ts";
import { TimerPort } from "@accounts-proxy/core/ports/outbound/system.ts";
import { FixedClock, MemoryCredentialStore, MemoryKeyValueStore, MemoryLogger, SequenceRandom } from "@accounts-proxy/test-support/fakes.ts";
import type { AntigravityAccount, AuthTokens } from "@accounts-proxy/provider-antigravity/domain/account.ts";
import type { StreamEnvelope } from "@accounts-proxy/provider-antigravity/domain/generate.ts";
import type { GenerateParams } from "@accounts-proxy/provider-antigravity/domain/upstream.ts";
import {
  AntigravityStatePort,
  AntigravityApiPort,
  type ActiveAccount,
} from "@accounts-proxy/provider-antigravity/ports/outbound/antigravity.ts";
import { RELAY_AGY_CATALOG_KEY, RelayAgyCatalog, RelayAgyModelList } from "@accounts-proxy/provider-relay-agy/adapters/outbound/relay-agy-catalog.ts";
import { RelayAgyUpstream } from "@accounts-proxy/provider-relay-agy/adapters/outbound/relay-agy-upstream.ts";
import type { RelayEnvelope } from "@accounts-proxy/provider-relay-agy/domain/relay-envelope.ts";
import type { RelayTurn } from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";
import type { RelayUpstreamInput } from "@accounts-proxy/provider-relay-agy/ports/outbound/relay-agy.ts";

const fixture = (): Record<string, unknown> =>
  JSON.parse(readFileSync(join(import.meta.dir, "..", "fixtures", "fetch-available-models.sample.json"), "utf8")) as Record<string, unknown>;

const tokens: AuthTokens = { accessToken: "at", refreshToken: "rt", expiresAt: 9_000_000_000_000 };
const acct = (overrides: Partial<AntigravityAccount> = {}): AntigravityAccount => ({ email: "me@x", tokens, projectIds: ["proj-1"], activeProjectId: "proj-1", ...overrides });

class FixedSession extends OAuthSessionPort<AntigravityAccount> {
  rotations = 0;
  constructor(private current: ActiveAccount = { id: "me@x", account: acct() }) {
    super();
  }
  async active(): Promise<ActiveAccount> {
    return this.current;
  }
  async forceRenew(_seen: ActiveAccount): Promise<ActiveAccount> {
    this.rotations += 1;
    this.current = { ...this.current, account: { ...this.current.account, tokens: { ...tokens, accessToken: `rotated-${this.rotations}` } } };
    return this.current;
  }
}

class ScriptedApi extends AntigravityApiPort {
  calls: string[] = [];
  streams: GenerateParams[] = [];
  signals: (AbortSignal | undefined)[] = [];
  models: () => Promise<Record<string, unknown>> = async () => fixture();
  stream: (params: GenerateParams, call: number) => AsyncIterable<StreamEnvelope> = async function* () {};
  async loadCodeAssist(): Promise<Record<string, unknown>> {
    return {};
  }
  async onboardUser(): Promise<Record<string, unknown>> {
    return {};
  }
  async fetchUserInfo(): Promise<{ email?: string }> {
    return {};
  }
  fetchAvailableModels(_tokens: AuthTokens): Promise<Record<string, unknown>> {
    this.calls.push("fetchAvailableModels");
    return this.models();
  }
  async retrieveUserQuotaSummary(): Promise<Record<string, unknown>> {
    return {};
  }
  streamGenerate(params: GenerateParams, _tokens: AuthTokens, signal?: AbortSignal): AsyncIterable<StreamEnvelope> {
    this.streams.push(params);
    this.signals.push(signal);
    return this.stream(params, this.streams.length);
  }
}

class MemoryState extends AntigravityStatePort {
  async sessionId(): Promise<string> {
    return "-42";
  }
  async signatures(): Promise<Record<string, string>> {
    return {};
  }
  async saveSignature(): Promise<void> {}
}

class InstantTimer extends TimerPort {
  readonly waits: number[] = [];
  async sleep(ms: number): Promise<void> {
    this.waits.push(ms);
  }
}

const signedIn = (...ids: string[]): MemoryCredentialStore => {
  const store = new MemoryCredentialStore();
  let pool: AccountPool = EMPTY_POOL;
  for (const id of ids) pool = upsertAccount(pool, { provider: "antigravity", id, label: id, data: {} });
  store.seed("antigravity", pool);
  return store;
};

const makeCatalog = (store = signedIn("me@x"), kv = new MemoryKeyValueStore(), session = new FixedSession()) => {
  const api = new ScriptedApi();
  const logger = new MemoryLogger();
  const list = new RelayAgyModelList(api, session, kv, new FixedClock(), logger, 24 * 3_600_000);
  return { api, logger, kv, store, list, catalog: new RelayAgyCatalog(list, store) };
};

describe("RelayAgyModelList and RelayAgyCatalog", () => {
  test("the list is fetched once under its own key; a miss fetches once more; unknown stays undefined [feature=relay-agy-chat-turn use-case=uc-no-account tier=component polarity=positive]", async () => {
    const { api, logger, kv, catalog } = makeCatalog();
    const listing = await catalog.listing();
    expect(listing.source).toBe("live");
    expect(listing.descriptors.map((d) => d.wireId)).toContain("gemini-2.5-flash-thinking");
    expect((await catalog.descriptor("gemini-2.5-flash-thinking"))?.enumPlaceholder).toBe("MODEL_GOOGLE_GEMINI_2_5_FLASH_THINKING");
    expect(api.calls).toEqual(["fetchAvailableModels"]);
    expect(kv.values.get(RELAY_AGY_CATALOG_KEY)).toMatchObject({ version: 1, account: "me@x" });
    expect(kv.values.has("antigravity/model-catalog")).toBe(false);
    expect(await catalog.descriptor("nope")).toBeUndefined();
    expect(api.calls).toEqual(["fetchAvailableModels", "fetchAvailableModels"]);
    expect(logger.lines).toContain("INFO relay-agy: model list first use: fetching");
    expect(logger.lines).toContain("INFO relay-agy: model list unknown model: fetching");
  });

  test("refresh reads the source now; a failed fetch answers the saved copy", async () => {
    const saved = makeCatalog();
    await saved.catalog.listing();
    const offline = makeCatalog(signedIn("me@x"), saved.kv);
    offline.api.models = () => Promise.reject(new UpstreamUnreachableError("antigravity", "getaddrinfo ENOTFOUND"));
    const listing = await offline.catalog.listing();
    expect(listing.source).not.toBe("unavailable");
    expect(listing.descriptors.length).toBeGreaterThan(0);
    const refreshed = await offline.catalog.refresh();
    expect(refreshed.descriptors.length).toBeGreaterThan(0);
  });

  test("a list kept for another account is fetched again for the active one", async () => {
    const kv = new MemoryKeyValueStore();
    const first = makeCatalog(signedIn("me@x"), kv);
    await first.catalog.listing();
    const stored = kv.values.get(RELAY_AGY_CATALOG_KEY) as Record<string, unknown>;
    stored["account"] = "other@x";
    const second = makeCatalog(signedIn("me@x"), kv);
    const listing = await second.catalog.listing();
    expect(listing.descriptors.length).toBeGreaterThan(0);
    expect(second.api.calls).toEqual(["fetchAvailableModels"]);
    expect(second.logger.lines).toContain("INFO relay-agy: model list account changed: fetching");
  });

  test("no active account refuses with provider_auth_required naming the Antigravity sign-in [feature=relay-agy-chat-turn use-case=uc-no-account tier=component polarity=negative]", async () => {
    const { catalog } = makeCatalog(signedIn());
    const error = await catalog.listing().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProviderAuthRequiredError);
    expect((error as ProviderAuthRequiredError).message).toContain("accounts-proxy login antigravity");
  });

  test("a stored copy of another shape is ignored and a first fetch with no saved copy fails without a built-in list", async () => {
    const corrupt = new MemoryKeyValueStore();
    corrupt.values.set(RELAY_AGY_CATALOG_KEY, "nope");
    const listed = makeCatalog(signedIn("me@x"), corrupt);
    expect((await listed.catalog.listing()).descriptors.length).toBeGreaterThan(0);
    expect(listed.api.calls).toEqual(["fetchAvailableModels"]);
    const wrongVersion = new MemoryKeyValueStore();
    wrongVersion.values.set(RELAY_AGY_CATALOG_KEY, { version: 2, fetchedAt: 1, account: "me@x", descriptors: [] });
    const again = makeCatalog(signedIn("me@x"), wrongVersion);
    expect((await again.catalog.listing()).descriptors.length).toBeGreaterThan(0);
    const firstFetchFails = makeCatalog();
    firstFetchFails.api.models = () => Promise.reject(new UpstreamUnreachableError("antigravity", "offline"));
    await expect(firstFetchFails.catalog.listing()).rejects.toBeInstanceOf(UpstreamUnreachableError);
    expect(firstFetchFails.logger.lines.some((line) => line.endsWith("→ no list"))).toBe(true);
  });

  // decode guard 1: a non-object, null or array stored value is not a snapshot. A stored null must be rejected by the
  // guard itself, not fall through to reading `v.version` (which would throw and be logged as an unreadable cache).
  test("a stored null is rejected by the shape guard itself, with no unreadable-cache warning", async () => {
    const kv = new MemoryKeyValueStore();
    kv.values.set(RELAY_AGY_CATALOG_KEY, null);
    const { logger, list } = makeCatalog(signedIn("me@x"), kv);
    const kept = await list.read();
    expect(kept.source).toBe("live");
    expect(kept.value.descriptors.length).toBeGreaterThan(0);
    expect(logger.lines.some((line) => line.includes("cache unreadable"))).toBe(false);
  });

  // decode guard 2: each `||` term independently rejects. Each stored value below fails exactly one term while the
  // other three would accept, so only a guard that ORs every term rejects it.
  test("a wrong version, a non-numeric fetchedAt and a non-string account are each rejected, alone", async () => {
    const fresh = new FixedClock().now();
    const wrongVersion = new MemoryKeyValueStore();
    wrongVersion.values.set(RELAY_AGY_CATALOG_KEY, { version: 2, fetchedAt: fresh, account: "me@x", descriptors: [] });
    const versioned = makeCatalog(signedIn("me@x"), wrongVersion);
    const versionKept = await versioned.list.read();
    expect(versionKept.source).toBe("live");
    expect(versioned.api.calls).toEqual(["fetchAvailableModels"]);

    const wrongFetchedAt = new MemoryKeyValueStore();
    wrongFetchedAt.values.set(RELAY_AGY_CATALOG_KEY, { version: 1, fetchedAt: "not-a-number", account: "me@x", descriptors: [] });
    const fetchedAt = makeCatalog(signedIn("me@x"), wrongFetchedAt);
    const fetchedAtKept = await fetchedAt.list.read();
    expect(fetchedAtKept.source).toBe("live");
    expect(fetchedAt.logger.lines).toContain("INFO relay-agy: model list first use: fetching");
    expect(fetchedAt.logger.lines.some((line) => line.includes("stale: fetching"))).toBe(false);

    const wrongAccount = new MemoryKeyValueStore();
    wrongAccount.values.set(RELAY_AGY_CATALOG_KEY, { version: 1, fetchedAt: fresh, account: 7, descriptors: [] });
    const account = makeCatalog(signedIn("me@x"), wrongAccount);
    const accountKept = await account.list.read();
    expect(accountKept.source).toBe("live");
    expect(accountKept.value.descriptors.length).toBeGreaterThan(0);
  });
});

describe("RelayAgyUpstream", () => {
  const turns = (last: RelayTurn["role"] = "user"): readonly RelayTurn[] =>
    last === "user" ? [{ role: "user", text: "hi" }] : [{ role: "user", text: "hi" }, { role: "tool", text: "r" }];
  const labels = {
    last_step_index: "2",
    model_enum: "MODEL_PLACEHOLDER_M73",
    trajectory_id: "traj",
    used_claude: "false",
    used_claude_conservative: "false",
    used_non_gemini_model: "false",
  };
  const envelope = (label: string): RelayEnvelope => ({ contents: [{ role: "user", parts: [{ text: label }] }], labels, generationConfig: {}, sessionId: "42" });
  const input = (overrides: Partial<RelayUpstreamInput> = {}): RelayUpstreamInput => ({
    modelWireId: "gemini-3.6-flash-low",
    modelEnum: "MODEL_PLACEHOLDER_M73",
    turns: turns(),
    build: (snapshot) => ({ ...envelope(`${snapshot.requestId}|${snapshot.sessionId}`), labels: snapshot.labels }),
    signal: undefined,
    ...overrides,
  });
  const drain = async <T>(iterable: AsyncIterable<T>): Promise<T[]> => {
    const out: T[] = [];
    for await (const item of iterable) out.push(item);
    return out;
  };

  const makeUpstream = (session = new FixedSession(), api = new ScriptedApi()) => {
    const timer = new InstantTimer();
    const logger = new MemoryLogger();
    return { api, session, logger, timer, upstream: new RelayAgyUpstream(api, session, new MemoryState(), new SequenceRandom(), new FixedClock(), timer, logger) };
  };

  test("the outer envelope is built with the trajectory and the bare responses are yielded", async () => {
    const { api, upstream } = makeUpstream();
    api.stream = async function* () {
      yield { response: { candidates: [{ content: { role: "model", parts: [{ text: "a" }] } }] } };
      yield { candidates: [{ content: { role: "model", parts: [{ text: "b" }] } }] };
    };
    const responses = await drain(upstream.stream(input()));
    expect(responses).toEqual([
      { candidates: [{ content: { role: "model", parts: [{ text: "a" }] } }] },
      { candidates: [{ content: { role: "model", parts: [{ text: "b" }] } }] },
    ]);
    expect(api.streams[0]!.project).toBe("proj-1");
    expect(api.streams[0]!.modelWireId).toBe("gemini-3.6-flash-low");
    expect(api.streams[0]!.body["sessionId"]).toBe("42");
    expect(api.streams[0]!.requestId).toMatch(/^agent\/uuid-1\/1800000000000\/uuid-2\/3$/);
  });

  test("a continuation keeps the trajectory and advances the step counter; a new conversation resets it", async () => {
    const { api, upstream } = makeUpstream();
    api.stream = async function* () {
      yield { response: { candidates: [] } };
    };
    await drain(upstream.stream(input()));
    await drain(upstream.stream(input()));
    expect(api.streams[1]!.requestId).toMatch(/^agent\/uuid-1\/1800000000000\/uuid-2\/6$/);
    await drain(upstream.stream({ ...input(), turns: [{ role: "user", text: "different" }] }));
    expect(api.streams[2]!.requestId).toMatch(/^agent\/uuid-\d+\/1800000000000\/uuid-\d+\/3$/);
  });

  test("the execution id is set on a later turn and dropped for a tool continuation", async () => {
    const { api, upstream } = makeUpstream();
    api.stream = async function* () {
      yield { response: { candidates: [] } };
    };
    await drain(upstream.stream(input()));
    await drain(upstream.stream({ ...input(), turns: [{ role: "user", text: "hi" }, { role: "assistant", text: "r" }, { role: "user", text: "more" }] }));
    await drain(upstream.stream({ ...input(), turns: [{ role: "user", text: "hi" }, { role: "assistant", text: "r" }, { role: "user", text: "more" }, { role: "tool", text: "t" }] }));
    const built = api.streams.map((params) => (params.body["labels"] as Record<string, unknown>)["last_execution_id"]);
    expect(built[0]).toBeUndefined();
    expect(built[1]).toBeString();
    expect(built[2]).toBe(built[1]);
  });

  test("the fallback project and a missing project both behave: projectIds[0] else provider_auth_required", async () => {
    const fallback = makeUpstream(new FixedSession({ id: "me@x", account: { email: "me@x", tokens, projectIds: ["proj-1"] } }));
    fallback.api.stream = async function* () {
      yield { response: { candidates: [] } };
    };
    await drain(fallback.upstream.stream(input()));
    expect(fallback.api.streams[0]!.project).toBe("proj-1");
    const none = makeUpstream(new FixedSession({ id: "me@x", account: { email: "me@x", tokens, projectIds: [] } }));
    await expect(drain(none.upstream.stream(input()))).rejects.toBeInstanceOf(ProviderAuthRequiredError);
  });

  test("401 rotates the token once before any yield, then the retry succeeds", async () => {
    const session = new FixedSession();
    const { api, upstream } = makeUpstream(session);
    api.stream = async function* (_params, call) {
      if (call === 1) throw new UpstreamError("relay-agy", 401, "expired");
      yield { response: { candidates: [] } };
    };
    expect(await drain(upstream.stream(input()))).toHaveLength(1);
    expect(session.rotations).toBe(1);
  });

  test("a second 401 in the same request propagates after the one rotation", async () => {
    const session = new FixedSession();
    const { api, upstream } = makeUpstream(session);
    api.stream = async function* () {
      throw new UpstreamError("relay-agy", 401, "expired");
    };
    await expect(drain(upstream.stream(input()))).rejects.toBeInstanceOf(UpstreamError);
    expect(session.rotations).toBe(1);
  });

  test("401 without a refresh token propagates without rotating", async () => {
    const session = new FixedSession({ id: "me@x", account: { email: "me@x", projectIds: ["proj-1"], tokens: { accessToken: "a", expiresAt: 9e12 } } });
    const { api, upstream } = makeUpstream(session);
    api.stream = async function* () {
      throw new UpstreamError("relay-agy", 401, "expired");
    };
    await expect(drain(upstream.stream(input()))).rejects.toBeInstanceOf(UpstreamError);
    expect(session.rotations).toBe(0);
  });

  test("the geo gate retries 2 s then 8 s and propagates after both; nothing is retried after a yield", async () => {
    const { api, timer, upstream } = makeUpstream();
    api.stream = async function* () {
      throw new UpstreamError("relay-agy", 400, "User location is not supported for the API use.");
    };
    await expect(drain(upstream.stream(input()))).rejects.toBeInstanceOf(UpstreamError);
    expect(timer.waits).toEqual([2000, 8000]);
    const afterYield = makeUpstream();
    afterYield.api.stream = async function* () {
      yield { response: { candidates: [] } };
      throw new UpstreamError("relay-agy", 400, "User location is not supported for the API use.");
    };
    await expect(drain(afterYield.upstream.stream(input()))).rejects.toBeInstanceOf(UpstreamError);
    expect(afterYield.timer.waits).toEqual([]);
  });

  // The geo gate is exactly a 400 whose body names the location: a 401 carrying the same text is an auth failure,
  // not a geo gate (both `&&` terms are required).
  test("a 401 whose body carries the location text is not a geo gate: it propagates with no retry", async () => {
    const { api, timer, upstream } = makeUpstream();
    api.stream = async function* () {
      throw new UpstreamError("relay-agy", 401, "User location is not supported for the API use.");
    };
    await expect(drain(upstream.stream(input()))).rejects.toBeInstanceOf(UpstreamError);
    expect(timer.waits).toEqual([]);
  });

  // The retry bound is exclusive: with one backoff step the second geo failure propagates instead of reading past
  // the array (`locationRetries < length`, never `<=`).
  test("with a single backoff step the second geo failure propagates instead of retrying past the array", async () => {
    const api = new ScriptedApi();
    const timer = new InstantTimer();
    const upstream = new RelayAgyUpstream(api, new FixedSession(), new MemoryState(), new SequenceRandom(), new FixedClock(), timer, new MemoryLogger(), [500]);
    api.stream = async function* () {
      throw new UpstreamError("relay-agy", 400, "User location is not supported for the API use.");
    };
    await expect(drain(upstream.stream(input()))).rejects.toBeInstanceOf(UpstreamError);
    expect(timer.waits).toEqual([500]);
    expect(api.streams).toHaveLength(2);
  });

  test("the caller's signal is forwarded to the API client", async () => {
    const { api, upstream } = makeUpstream();
    api.stream = async function* () {
      yield { response: { candidates: [] } };
    };
    const controller = new AbortController();
    await drain(upstream.stream(input({ signal: controller.signal })));
    expect(api.signals[0]).toBe(controller.signal);
  });
});
