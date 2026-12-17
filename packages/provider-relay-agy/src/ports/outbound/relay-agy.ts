// Provider-internal abstractions for relay-agy. The provider depends only on these and the core ports; the
// composition root wires the adapters (AGENTS.md §2). The upstream abstraction carries the ported envelope seam:
// the caller-format turn has already been translated and the outer cloudcode-pa envelope is built by the adapter
// from the trajectory snapshot, exactly as the measured agy client does.
import type { ModelsSource } from "@accounts-proxy/core/domain/models.ts";
import type { RelayEnvelope } from "@accounts-proxy/provider-relay-agy/domain/relay-envelope.ts";
import type { RelayModelDescriptor } from "@accounts-proxy/provider-relay-agy/domain/relay-models.ts";
import type { RelayTurn, TrajectorySnapshot } from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";

export type RelayAgyListing = { readonly source: ModelsSource; readonly descriptors: readonly RelayModelDescriptor[] };

/**
 * The durable `thoughtSignature` store of the replayed Gemini calls (AGENTS.md §3 wire law 6): the cached signature
 * per function-call id, read once per turn, written for every signed response part.
 */
export abstract class RelaySignatureStorePort {
  abstract signatures(): Promise<Readonly<Record<string, string>>>;
  abstract saveSignature(callId: string, signature: string): Promise<void>;
}

/** The ported `fetchAvailableModels` list: the signed-in account's, kept under the shared model-list rules. */
export abstract class RelayAgyCatalogPort {
  /** The kept list while it is the active account's. */
  abstract listing(): Promise<RelayAgyListing>;
  /** The list fetched now. */
  abstract refresh(): Promise<RelayAgyListing>;
  /** A model of the kept list; a model the list lacks fetches the list once more. */
  abstract descriptor(wireId: string): Promise<RelayModelDescriptor | undefined>;
}

export type RelayUpstreamInput = {
  readonly modelWireId: string;
  readonly modelEnum: string;
  /** The conversation as the trajectory sees it. */
  readonly turns: readonly RelayTurn[];
  /** The inner request for the trajectory snapshot (labels, requestId, sessionId) of this logical request. */
  readonly build: (snapshot: TrajectorySnapshot) => RelayEnvelope;
  readonly signal?: AbortSignal | undefined;
};

/**
 * One logical generation through cloudcode-pa: the trajectory snapshot once, proactive refresh, one 401 rotation
 * and the transient geo-gate retries — both only before anything was yielded — and the step counter after a
 * completed stream. Each yielded item is the bare public `GenerateContentResponse` (the outer envelope removed).
 */
export abstract class RelayAgyUpstreamPort {
  abstract stream(input: RelayUpstreamInput): AsyncIterable<Record<string, unknown>>;
}
