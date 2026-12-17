// Unit tier: the usable-account rule behind uc-no-account. `RelayAgyCatalog.listing` reads `activeAccount` before any
// turn and refuses with provider_auth_required when it is undefined; the component tier proves the provider turns
// that refusal into 503 provider_disabled. This file carries the pure rule itself.
import { describe, expect, test } from "bun:test";
import { activeAccount, type AccountCredential, type AccountPool } from "@accounts-proxy/core/domain/accounts.ts";

const account = (id: string): AccountCredential => ({ provider: "antigravity", id, label: id, data: {} });

describe("activeAccount", () => {
  test("the active account is the usable one [feature=relay-agy-chat-turn use-case=uc-no-account tier=unit polarity=positive]", () => {
    const pool: AccountPool = { accounts: [account("a@x"), account("b@x")], activeId: "b@x" };
    expect(activeAccount(pool)?.id).toBe("b@x");
  });

  test("no active account is unusable, and no other stored account is picked [feature=relay-agy-chat-turn use-case=uc-no-account tier=unit polarity=negative]", () => {
    expect(activeAccount({ accounts: [] })).toBeUndefined();
    expect(activeAccount({ accounts: [account("a@x")] })).toBeUndefined();
    expect(activeAccount({ accounts: [account("a@x")], activeId: "gone@x" })).toBeUndefined();
  });
});
