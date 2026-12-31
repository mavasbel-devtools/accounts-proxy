import { describe, expect, test } from "bun:test";
import { accountOwner, activeAccount, type AccountCredential, type AccountPool } from "@accounts-proxy/core/domain/accounts.ts";
import { PROVIDER_IDS } from "@accounts-proxy/core/domain/models.ts";

describe("account roster", () => {
  const a: AccountCredential = { provider: "antigravity", id: "a@x", label: "a@x", data: { t: 1 } };
  const b: AccountCredential = { provider: "antigravity", id: "b@x", label: "b@x", data: { t: 2 } };

  test.each([
    ["relay-agy", "antigravity"],
    ["opencode-go", "opencode"],
    ["antigravity", "antigravity"],
    ["claude", "claude"],
  ] as const)("accountOwner(%p) = %p", (provider, owner) => {
    expect(accountOwner(provider)).toBe(owner);
  });

  test("every provider id maps to a defined owner and only the shared mappings differ from identity", () => {
    const expected: Record<(typeof PROVIDER_IDS)[number], (typeof PROVIDER_IDS)[number]> = {
      claude: "claude",
      antigravity: "antigravity",
      openai: "openai",
      openrouter: "openrouter",
      opencode: "opencode",
      "opencode-go": "opencode",
      "cheaper-inference": "cheaper-inference",
      "relay-agy": "antigravity",
      freeai: "freeai",
    };
    for (const provider of PROVIDER_IDS) {
      const owner = accountOwner(provider);
      expect(owner).toBeDefined();
      expect(owner).toBe(expected[provider]);
    }
  });

  test("activeAccount returns the account whose id matches activeId", () => {
    const pool: AccountPool = { accounts: [a, b], activeId: "b@x" };
    const snapshot: AccountPool = { accounts: [a, b], activeId: "b@x" };
    expect(activeAccount(pool)).toBe(b);
    expect(pool).toEqual(snapshot);
    expect(activeAccount(pool)).toBe(b);
  });

  test("activeAccount returns undefined when activeId names no account or the pool is empty", () => {
    const missing: AccountPool = { accounts: [a, b], activeId: "gone@x" };
    const snapshot: AccountPool = { accounts: [a, b], activeId: "gone@x" };
    expect(activeAccount(missing)).toBeUndefined();
    expect(missing).toEqual(snapshot);
    expect(activeAccount({ accounts: [] })).toBeUndefined();
  });
});
