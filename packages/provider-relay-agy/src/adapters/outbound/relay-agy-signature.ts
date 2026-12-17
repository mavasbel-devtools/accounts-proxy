// The relay-agy signature store: the durable per-install `thoughtSignature` cache over the state store the shared
// Google account already owns (AGENTS.md §3 wire law 6).
//
// Provenance: this adapter delegates to `AntigravityStatePort` rather than opening a second store, so one account
// has one cache. The insertion-order oldest-eviction cap of 2000 entries is that store's semantics, copied from
// opencode-antigravity-auth SignatureStoreAdapter and implemented in
// `packages/provider-antigravity/src/adapters/outbound/antigravity-state.ts` (`saveSignature`, 41–48; `SIGNATURE_CAP`
// in `packages/provider-antigravity/src/domain/constants.ts`); no second copy of the cache exists here.
import type { AntigravityStatePort } from "@accounts-proxy/provider-antigravity/ports/outbound/antigravity.ts";
import { RelaySignatureStorePort } from "@accounts-proxy/provider-relay-agy/ports/outbound/relay-agy.ts";

export class RelayAgySignatureStore extends RelaySignatureStorePort {
  constructor(private readonly state: AntigravityStatePort) {
    super();
  }

  signatures(): Promise<Readonly<Record<string, string>>> {
    return this.state.signatures();
  }

  saveSignature(callId: string, signature: string): Promise<void> {
    return this.state.saveSignature(callId, signature);
  }
}
