// relay-agy model catalog: the ported `fetchAvailableModels` answer, kept under its own key
// (`relay-agy/model-catalog`, never a shared Antigravity copy) and fetched through the shared Google account's
// session and API client. The rules mirror `AntigravityCatalog` (plan 2026-10-28-13-40 M1–M6): the list is fetched
// at start, reused, refreshed in the background past `modelListMaxAgeMinutes`, a failed fetch answers the saved copy,
// a list kept for another account is fetched again, and an unknown id fetches the list once more.
import { activeAccount } from "@accounts-proxy/core/domain/accounts.ts";
import { ProviderAuthRequiredError } from "@accounts-proxy/core/domain/errors.ts";
import type { JsonValue } from "@accounts-proxy/core/domain/json.ts";
import type { KeptList, ListSnapshot } from "@accounts-proxy/core/domain/model-list.ts";
import type { CredentialStorePort } from "@accounts-proxy/core/ports/outbound/credentials.ts";
import { ModelListCacheBase } from "@accounts-proxy/core/ports/outbound/model-list-cache.ts";
import type { KeyValueStorePort } from "@accounts-proxy/core/ports/outbound/state.ts";
import type { ClockPort, LoggerPort } from "@accounts-proxy/core/ports/outbound/system.ts";
import { withActive } from "@accounts-proxy/provider-antigravity/adapters/outbound/with-active.ts";
import type { AntigravityApiPort, AntigravitySessionPort } from "@accounts-proxy/provider-antigravity/ports/outbound/antigravity.ts";
import { toRelayDescriptors, type RelayModelDescriptor } from "@accounts-proxy/provider-relay-agy/domain/relay-models.ts";
import { RelayAgyCatalogPort, type RelayAgyListing } from "@accounts-proxy/provider-relay-agy/ports/outbound/relay-agy.ts";

export const RELAY_AGY_CATALOG_KEY = "relay-agy/model-catalog";

/** One account's list: the account it was fetched for and its models. */
export type RelayAccountModels = { readonly account: string; readonly descriptors: readonly RelayModelDescriptor[] };

export class RelayAgyCatalog extends RelayAgyCatalogPort {
  constructor(
    private readonly list: ModelListCacheBase<RelayAccountModels>,
    private readonly store: CredentialStorePort,
  ) {
    super();
  }

  /** The kept list while it is the active account's; the active account is read without renewing its token. */
  async listing(): Promise<RelayAgyListing> {
    const active = activeAccount(await this.store.load("antigravity"));
    if (active === undefined) throw new ProviderAuthRequiredError("relay-agy", "no active Google account; run `accounts-proxy login antigravity`");
    const kept = await this.list.read();
    return listingOf(kept.value.account === active.id ? kept : await this.list.fetch("account changed"));
  }

  async refresh(): Promise<RelayAgyListing> {
    return listingOf(await this.list.fetch("refresh"));
  }

  async descriptor(wireId: string): Promise<RelayModelDescriptor | undefined> {
    const find = (listing: RelayAgyListing) => listing.descriptors.find((d) => d.wireId === wireId);
    return find(await this.listing()) ?? find(listingOf(await this.list.fetch("unknown model")));
  }
}

const listingOf = ({ source, value }: KeptList<RelayAccountModels>): RelayAgyListing => ({ source, descriptors: value.descriptors });

/** The active account's ported `fetchAvailableModels` answer and its stored copy. */
export class RelayAgyModelList extends ModelListCacheBase<RelayAccountModels> {
  protected readonly label = "relay-agy";
  protected readonly cacheKey = RELAY_AGY_CATALOG_KEY;

  constructor(
    private readonly api: AntigravityApiPort,
    private readonly session: AntigravitySessionPort,
    store: KeyValueStorePort,
    clock: ClockPort,
    logger: LoggerPort,
    maxAgeMs: number,
  ) {
    super(store, clock, logger, maxAgeMs);
  }

  protected async fetchLive(): Promise<RelayAccountModels> {
    return withActive(this.session, async (active) => ({ account: active.id, descriptors: toRelayDescriptors(await this.api.fetchAvailableModels(active.account.tokens)) }));
  }

  protected decode(value: JsonValue | undefined): ListSnapshot<RelayAccountModels> | undefined {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
    const v = value as { version?: unknown; fetchedAt?: unknown; account?: unknown; descriptors?: unknown };
    if (v.version !== 1 || typeof v.fetchedAt !== "number" || typeof v.account !== "string" || !Array.isArray(v.descriptors)) return undefined;
    return { fetchedAt: v.fetchedAt, value: { account: v.account, descriptors: v.descriptors as RelayModelDescriptor[] } };
  }

  protected encode(snapshot: ListSnapshot<RelayAccountModels>): JsonValue {
    return { version: 1, fetchedAt: snapshot.fetchedAt, account: snapshot.value.account, descriptors: snapshot.value.descriptors } as unknown as JsonValue;
  }

  protected count(value: RelayAccountModels): number {
    return value.descriptors.length;
  }

  protected builtin(): undefined {
    return undefined;
  }
}
