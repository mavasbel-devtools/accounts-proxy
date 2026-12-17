// Unit tier: relay-alias.ts — the relay-owned forward rewrite (no whole-payload skip, per-entry collision) and the
// copied antigravity reverse path (deep rewrite on complete frames).
import { describe, expect, test } from "bun:test";
import { applyForwardAliases, applyReverseAliases } from "@accounts-proxy/provider-relay-agy/domain/relay-alias.ts";

describe("applyForwardAliases", () => {
  test("rewrites every tools.opencode. occurrence, including nested strings and arrays", () => {
    const payload = {
      tools: [{ functionDeclarations: [{ name: "tools.opencode.session_move" }, { name: "tools.opencode.session_list" }] }],
      contents: [{ role: "user", parts: [{ text: "use tools.opencode.session_move now" }] }],
      count: 2,
      flag: null,
    };
    const output = applyForwardAliases(payload, () => undefined) as typeof payload;
    expect(output.tools[0]!.functionDeclarations.map((d) => d.name)).toEqual(["tools.agy.session_move", "tools.agy.session_list"]);
    expect(output.contents[0]!.parts[0]!.text).toBe("use tools.agy.session_move now");
    expect(output.count).toBe(2);
    expect(output.flag).toBeNull();
  });

  test("an already-aliased payload is not skipped: both namespaces survive and the opencode one is rewritten", () => {
    const payload = { names: ["tools.agy.session_list", "tools.opencode.session_move"] };
    const collisions: string[] = [];
    expect(applyForwardAliases(payload, (entry) => collisions.push(entry))).toEqual({ names: ["tools.agy.session_list", "tools.agy.session_move"] });
    expect(collisions).toEqual([]);
  });

  test("a collision with the default callback is kept silently", () => {
    expect(applyForwardAliases(["tools.opencode.x", "tools.agy.x"], () => undefined)).toEqual(["tools.opencode.x", "tools.agy.x"]);
  });

  test("a per-entry collision skips only that entry and reports it", () => {    const payload = { names: ["tools.opencode.session_move", "tools.agy.session_move", "tools.opencode.other"] };
    const collisions: string[] = [];
    const output = applyForwardAliases(payload, (entry) => collisions.push(entry)) as { names: string[] };
    expect(output.names).toEqual(["tools.opencode.session_move", "tools.agy.session_move", "tools.agy.other"]);
    expect(collisions).toEqual(["tools.opencode.session_move"]);
  });

  test("a token at the end of a string is rewritten; a non-suffix next char is left in place", () => {
    expect(applyForwardAliases(["tools.opencode."], () => undefined)).toEqual(["tools.agy."]);
    expect(applyForwardAliases(["x tools.opencode.foo/bar"], () => undefined)).toEqual(["x tools.agy.foo/bar"]);
    expect(applyForwardAliases(["tools.opencode.", "tools.agy."], () => undefined)).toEqual(["tools.agy.", "tools.agy."]);
  });

  test("the default collision callback is a no-op and a non-string leaf passes through", () => {
    const value = { a: 1, b: [true, undefined], c: null };
    expect(applyForwardAliases(value, () => undefined)).toEqual(value);
    expect(applyForwardAliases("nothing", () => undefined) as string).toBe("nothing");
  });

  test("the rewrite is table-driven: a custom table rewrites its own tokens", () => {
    const table = [
      { from: "a.", to: "b." },
      { from: "c.", to: "d." },
    ];
    expect(applyForwardAliases("a.x c.y", () => undefined, table)).toBe("b.x d.y");
  });
});

describe("applyReverseAliases", () => {
  test("restores tools.opencode. in every nested string, with the default and a custom table", () => {
    const payload = { names: ["tools.agy.session_move"], nested: [{ text: "see tools.agy.session_list" }] };
    expect(applyReverseAliases(payload)).toEqual({ names: ["tools.opencode.session_move"], nested: [{ text: "see tools.opencode.session_list" }] });
    expect(applyReverseAliases("b.x", [{ from: "a.", to: "b." }])).toBe("a.x");
  });
});
