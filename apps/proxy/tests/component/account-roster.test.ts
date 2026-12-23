// Component tier: the shared Google account is administered through relay-agy over the antigravity store, and both
// provider catalogs follow the active account across a switch. Fakes stand at the existing ports only.
import { describe, expect, test } from "bun:test";
import {
  activeAccount,
  EMPTY_POOL,
  markNeedsLogin,
  upsertAccount,
  type AccountCredential,
  type AccountPool,
} from "@accounts-proxy/core/domain/accounts.ts";
import { ProviderAuthRequiredError, UnknownAccountError, UpstreamUnreachableError } from "@accounts-proxy/core/domain/errors.ts";
import { OAuthSessionPort } from "@accounts-proxy/core/ports/outbound/session.ts";
import { FixedClock, MemoryCredentialStore, MemoryKeyValueStore, MemoryLogger } from "@accounts-proxy/test-support/fakes.ts";
import { AntigravityCatalog, AntigravityModelList, ANTIGRAVITY_CATALOG_KEY } from "@accounts-proxy/provider-antigravity/adapters/outbound/antigravity-catalog.ts";
import { fromCredential, type AntigravityAccount, type AuthTokens } from "@accounts-proxy/provider-antigravity/domain/account.ts";
import type { StreamEnvelope } from "@accounts-proxy/provider-antigravity/domain/generate.ts";
import { AntigravityApiPort, type ActiveAccount } from "@accounts-proxy/provider-antigravity/ports/outbound/antigravity.ts";
import { RelayAgyCatalog, RelayAgyModelList, RELAY_AGY_CATALOG_KEY } from "@accounts-proxy/provider-relay-agy/adapters/outbound/relay-agy-catalog.ts";
import { AccountAdminService } from "@accounts-proxy/proxy/application/account-services.ts";

const FAR_FUTURE = 9_000_000_000_000;

function credential(id: string, label: string, accessToken: string): AccountCredential {
  return {
    provider: "antigravity",
    id,
    label,
    data: {
      email: id,
      tokens: { accessToken, refreshToken: `rt-${id}`, expiresAt: FAR_FUTURE },
      projectIds: ["proj-1"],
      activeProjectId: "proj-1",
    },
  };
}

const A = credential("a@example", "Alpha", "token-a");
const B = credential("b@example", "Beta", "token-b");
const C = credential("c@example", "c@example", "token-c");

function seeded(activeId: string | undefined, ...accounts: AccountCredential[]): MemoryCredentialStore {
  const store = new MemoryCredentialStore();
  const pool: AccountPool = activeId === undefined ? { accounts } : { accounts, activeId };
  store.seed("antigravity", pool);
  return store;
}

/** A roster answer with one model; each account has a disjoint one so an old roster cannot satisfy the oracle. */
function roster(wireId: string, enumPlaceholder: string): Record<string, unknown> {
  return {
    models: {
      [wireId]: {
        displayName: wireId,
        maxTokens: 1_024,
        maxOutputTokens: 128,
        supportsThinking: true,
        thinkingBudget: 500,
        model: enumPlaceholder,
      },
    },
  };
}

/** The catalog's session over the shared store: the active account's stored access token reaches the API fake. */
class StoreSession extends OAuthSessionPort<AntigravityAccount> {
  constructor(private readonly store: MemoryCredentialStore) {
    super();
  }
  async active(): Promise<ActiveAccount> {
    const stored = activeAccount(await this.store.load("antigravity"));
    if (stored === undefined) throw new ProviderAuthRequiredError("antigravity", "no active account");
    const account = fromCredential(stored);
    if (account === undefined) throw new ProviderAuthRequiredError("antigravity", `stored credential of ${stored.id} is unreadable`);
    return { id: stored.id, account };
  }
  async forceRenew(seen: ActiveAccount): Promise<ActiveAccount> {
    return seen;
  }
}

/** Records every `fetchAvailableModels` access token and answers from the per-token table (or fails on request). */
class RosterApi extends AntigravityApiPort {
  readonly calls: string[] = [];
  readonly failures = new Set<string>();
  constructor(readonly rosters: Map<string, Record<string, unknown>>) {
    super();
  }
  async loadCodeAssist(): Promise<Record<string, unknown>> {
    return {};
  }
  async onboardUser(): Promise<Record<string, unknown>> {
    return {};
  }
  async fetchUserInfo(): Promise<{ readonly email?: string }> {
    return {};
  }
  async fetchAvailableModels(tokens: AuthTokens): Promise<Record<string, unknown>> {
    this.calls.push(tokens.accessToken);
    if (this.failures.has(tokens.accessToken)) throw new UpstreamUnreachableError("antigravity", "offline");
    return this.rosters.get(tokens.accessToken) ?? {};
  }
  async retrieveUserQuotaSummary(): Promise<Record<string, unknown>> {
    return {};
  }
  async *streamGenerate(): AsyncIterable<StreamEnvelope> {}
}

function catalogs(
  store: MemoryCredentialStore,
  api: RosterApi,
  kv = new MemoryKeyValueStore(),
  clock = new FixedClock(1_000),
  logger = new MemoryLogger(),
) {
  const session = new StoreSession(store);
  const antigravityList = new AntigravityModelList(api, session, kv, clock, logger, 24 * 3_600_000);
  const relayAgyList = new RelayAgyModelList(api, session, kv, clock, logger, 24 * 3_600_000);
  return {
    kv,
    clock,
    logger,
    antigravity: new AntigravityCatalog(antigravityList, store),
    relay: new RelayAgyCatalog(relayAgyList, store),
  };
}

const ids = (listing: { readonly descriptors: readonly { readonly wireId: string }[] }) => listing.descriptors.map((d) => d.wireId);

describe("shared account administration through relay-agy", () => {
  test("list relay-agy reads the antigravity pool: active mark, label and needsLogin match list antigravity", async () => {
    const pool = upsertAccount(upsertAccount(EMPTY_POOL, A), B);
    const store = new MemoryCredentialStore();
    store.seed("antigravity", markNeedsLogin({ ...pool, activeId: A.id }, B, "grant rejected"));
    const admin = new AccountAdminService(store);
    const antigravity = await admin.list("antigravity");
    const relay = await admin.list("relay-agy");
    expect(antigravity).toEqual([
      { provider: "antigravity", id: "a@example", label: "Alpha", active: true },
      { provider: "antigravity", id: "b@example", label: "Beta", active: false, needsLogin: "grant rejected" },
    ]);
    expect(relay).toEqual([
      { provider: "relay-agy", id: "a@example", label: "Alpha", active: true },
      { provider: "relay-agy", id: "b@example", label: "Beta", active: false, needsLogin: "grant rejected" },
    ]);
    expect(relay.map(({ provider: _provider, ...row }) => row)).toEqual(antigravity.map(({ provider: _provider, ...row }) => row));
    expect(store.saves).toBe(0);
    expect(store.pools.has("relay-agy")).toBe(false);
    expect(await new AccountAdminService(new MemoryCredentialStore()).list("relay-agy")).toEqual([]);
  });

  test("use relay-agy updates the antigravity activeId and returns the relay-agy summary; an unknown id writes nothing", async () => {
    const store = seeded(A.id, A, B);
    const admin = new AccountAdminService(store);
    expect(await admin.use("relay-agy", B.id)).toEqual({ provider: "relay-agy", id: "b@example", label: "Beta", active: true });
    expect(store.saves).toBe(1);
    const afterUse = await store.load("antigravity");
    expect(afterUse.activeId).toBe(B.id);
    expect(afterUse.accounts).toEqual([A, B]);
    expect(store.pools.has("relay-agy")).toBe(false);
    const error = await admin.use("relay-agy", "missing@example").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UnknownAccountError);
    expect(error).toMatchObject({ provider: "relay-agy", accountId: "missing@example" });
    expect((error as Error).message).toBe('no relay-agy account "missing@example"');
    expect(store.saves).toBe(1);
    expect(await store.load("antigravity")).toEqual(afterUse);
  });

  test("remove relay-agy removes from the antigravity pool: inactive keeps the active, active leaves none, unknown writes nothing", async () => {
    const store = seeded(A.id, A, B, C);
    const admin = new AccountAdminService(store);
    expect(await admin.remove("relay-agy", B.id)).toEqual([
      { provider: "relay-agy", id: "a@example", label: "Alpha", active: true },
      { provider: "relay-agy", id: "c@example", label: "c@example", active: false },
    ]);
    const afterInactive = await store.load("antigravity");
    expect(afterInactive.activeId).toBe(A.id);
    expect(afterInactive.accounts.map((a) => a.id)).toEqual([A.id, C.id]);
    expect(await admin.remove("relay-agy", A.id)).toEqual([{ provider: "relay-agy", id: "c@example", label: "c@example", active: false }]);
    const afterActive = await store.load("antigravity");
    expect(afterActive.activeId).toBeUndefined();
    expect(afterActive.accounts).toEqual([C]);
    const error = await admin.remove("relay-agy", "missing@example").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UnknownAccountError);
    expect(error).toMatchObject({ provider: "relay-agy", accountId: "missing@example" });
    expect(await store.load("antigravity")).toEqual(afterActive);
    expect(store.pools.has("relay-agy")).toBe(false);
    expect(await admin.remove("relay-agy", C.id)).toEqual([]);
    expect(await store.load("antigravity")).toEqual({ accounts: [] });
  });
});

describe("antigravity and relay-agy catalogs follow the shared active account", () => {
  const rosters = (): Map<string, Record<string, unknown>> =>
    new Map([
      ["token-a", roster("a-only", "MODEL_PLACEHOLDER_A1")],
      ["token-b", roster("b-only", "MODEL_PLACEHOLDER_B1")],
    ]);

  test("a switch from a@example to b@example fetches both catalogs under separate cache keys and returns only b descriptors", async () => {
    const store = seeded(A.id, A, B);
    const api = new RosterApi(rosters());
    const made = catalogs(store, api);
    expect(ids(await made.antigravity.listing())).toEqual(["a-only"]);
    expect(ids(await made.relay.listing())).toEqual(["a-only"]);
    expect(api.calls).toEqual(["token-a", "token-a"]);
    expect(made.kv.values.has(ANTIGRAVITY_CATALOG_KEY)).toBe(true);
    expect(made.kv.values.has(RELAY_AGY_CATALOG_KEY)).toBe(true);
    expect(ANTIGRAVITY_CATALOG_KEY).not.toBe(RELAY_AGY_CATALOG_KEY);

    await new AccountAdminService(store).use("relay-agy", B.id);
    const antigravity = await made.antigravity.listing();
    const relay = await made.relay.listing();
    expect([antigravity.source, relay.source]).toEqual(["live", "live"]);
    expect(ids(antigravity)).toEqual(["b-only"]);
    expect(ids(relay)).toEqual(["b-only"]);
    expect(ids(antigravity)).not.toContain("a-only");
    expect(ids(relay)).not.toContain("a-only");
    expect(api.calls).toEqual(["token-a", "token-a", "token-b", "token-b"]);
    expect(made.kv.values.get(ANTIGRAVITY_CATALOG_KEY)).toMatchObject({ account: B.id });
    expect(made.kv.values.get(RELAY_AGY_CATALOG_KEY)).toMatchObject({ account: B.id });
    expect(made.logger.lines).toContain("INFO antigravity: model list account changed: fetching");
    expect(made.logger.lines).toContain("INFO relay-agy: model list account changed: fetching");
  });

  test("no active account refuses both catalogs with provider_auth_required naming the antigravity sign-in and fetches nothing", async () => {
    for (const store of [seeded(undefined, A, B), new MemoryCredentialStore()]) {
      const api = new RosterApi(rosters());
      const made = catalogs(store, api);
      const antigravityError = await made.antigravity.listing().catch((caught: unknown) => caught);
      const relayError = await made.relay.listing().catch((caught: unknown) => caught);
      expect(antigravityError).toBeInstanceOf(ProviderAuthRequiredError);
      expect(relayError).toBeInstanceOf(ProviderAuthRequiredError);
      expect((antigravityError as ProviderAuthRequiredError).provider).toBe("antigravity");
      expect((relayError as ProviderAuthRequiredError).provider).toBe("relay-agy");
      expect((antigravityError as Error).message).toContain("accounts-proxy login antigravity");
      expect((relayError as Error).message).toContain("accounts-proxy login antigravity");
      expect(api.calls).toEqual([]);
      expect((await store.load("antigravity")).activeId).toBeUndefined();
    }
  });

  test("a failed refresh keeps the active account's kept list; a first fetch with no kept list fails", async () => {
    const store = seeded(A.id, A, B);
    const api = new RosterApi(rosters());
    const made = catalogs(store, api);
    expect(ids(await made.antigravity.listing())).toEqual(["a-only"]);
    expect(ids(await made.relay.listing())).toEqual(["a-only"]);
    api.failures.add("token-a");
    const antigravity = await made.antigravity.refresh();
    const relay = await made.relay.refresh();
    expect([antigravity.source, relay.source]).toEqual(["cache", "cache"]);
    expect([ids(antigravity), ids(relay)]).toEqual([["a-only"], ["a-only"]]);
    expect(api.calls).toEqual(["token-a", "token-a", "token-a", "token-a"]);

    const failing = new RosterApi(rosters());
    failing.failures.add("token-a");
    const fresh = catalogs(store, failing);
    await expect(fresh.antigravity.listing()).rejects.toBeInstanceOf(UpstreamUnreachableError);
    await expect(fresh.relay.listing()).rejects.toBeInstanceOf(UpstreamUnreachableError);
  });

  test("malformed stored lists are rejected and refetched; a malformed answer for the new account never leaks the old roster", async () => {
    const store = seeded(A.id, A, B);
    const kv = new MemoryKeyValueStore();
    for (const key of [ANTIGRAVITY_CATALOG_KEY, RELAY_AGY_CATALOG_KEY]) {
      kv.values.set(key, { version: 1, fetchedAt: 1_000, account: A.id, descriptors: "not-an-array" });
    }
    const api = new RosterApi(rosters());
    const made = catalogs(store, api, kv);
    expect(ids(await made.antigravity.listing())).toEqual(["a-only"]);
    expect(ids(await made.relay.listing())).toEqual(["a-only"]);
    expect(api.calls).toEqual(["token-a", "token-a"]);
    expect(kv.values.get(ANTIGRAVITY_CATALOG_KEY)).toMatchObject({ account: A.id });
    expect(kv.values.get(RELAY_AGY_CATALOG_KEY)).toMatchObject({ account: A.id });

    await new AccountAdminService(store).use("relay-agy", B.id);
    // The real API client normalizes a non-object/malformed success body to {}: no descriptors and no old roster.
    api.rosters.set("token-b", {});
    const antigravity = await made.antigravity.listing();
    const relay = await made.relay.listing();
    expect([antigravity.source, relay.source]).toEqual(["live", "live"]);
    expect([ids(antigravity), ids(relay)]).toEqual([[], []]);
    expect(api.calls).toEqual(["token-a", "token-a", "token-b", "token-b"]);

    const emptyStored = new MemoryKeyValueStore();
    emptyStored.values.set(ANTIGRAVITY_CATALOG_KEY, { version: 1, fetchedAt: 1_000, account: A.id, descriptors: [] });
    emptyStored.values.set(RELAY_AGY_CATALOG_KEY, { version: 1, fetchedAt: 1_000, account: A.id, descriptors: [] });
    api.rosters.set("token-b", roster("b-only", "MODEL_PLACEHOLDER_B1"));
    const next = catalogs(store, api, emptyStored);
    expect(ids(await next.antigravity.listing())).toEqual(["b-only"]);
    expect(ids(await next.relay.listing())).toEqual(["b-only"]);
  });
});
