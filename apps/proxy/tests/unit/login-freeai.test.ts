// Login help and CLI option handling for the FreeAI API-key gateway: help documents the hidden key prompt and exits 0
// without invoking login; valid and invalid invocations map to exit 0/2 before any sign-in call.
import { describe, expect, test } from "bun:test";
import type { AccountSummary, LoginOptions } from "@accounts-proxy/core/ports/inbound/accounts.ts";
import { LoginPort } from "@accounts-proxy/core/ports/inbound/accounts.ts";
import type { ProviderId } from "@accounts-proxy/core/domain/models.ts";
import { CommandRoot, type CommandHelp } from "@accounts-proxy/proxy/adapters/inbound/cli/command.ts";
import { CommandLineDriver } from "@accounts-proxy/proxy/adapters/inbound/cli/command-line-driver.ts";
import { HelpCommand, helpCommandHelp } from "@accounts-proxy/proxy/adapters/inbound/cli/help-command.ts";
import { DEFAULT_LOGIN_TIMEOUT_S, LOGIN_HELP, LoginCommand } from "@accounts-proxy/proxy/adapters/inbound/cli/commands/login-command.ts";
import { PROGRAM } from "@accounts-proxy/proxy/adapters/inbound/cli/commands/arguments.ts";

class FakeLogin extends LoginPort {
  calls: [ProviderId, Omit<LoginOptions, "onAuthorizeUrl" | "onUserCode">][] = [];
  async login(provider: ProviderId, options: LoginOptions): Promise<AccountSummary> {
    this.calls.push([provider, { manual: options.manual, fresh: options.fresh, key: options.key, timeoutMs: options.timeoutMs }]);
    return { provider, id: "key-70ae5673", label: "key-70ae5673", active: true };
  }
}

function cli() {
  const login = new FakeLogin();
  const helpHelp = helpCommandHelp([{ name: `${PROGRAM} login`, text: "sign in to a provider" }], [{ name: "<command>", text: "command name" }]);
  const rootHelp: CommandHelp = {
    name: "",
    synopsis: ["<command>"],
    summary: "the proxy",
    description: [],
    exits: [
      { name: "0", text: "success" },
      { name: "1", text: "error" },
      { name: "2", text: "usage error" },
    ],
    examples: [{ name: `${PROGRAM} login freeai`, text: "sign in" }, { name: `${PROGRAM} help`, text: "help" }],
    subcommands: [LOGIN_HELP, helpHelp],
  };
  const out: string[] = [];
  const err: string[] = [];
  const root = new CommandRoot(rootHelp, [new LoginCommand(login), new HelpCommand(rootHelp, PROGRAM, helpHelp)]);
  const driver = new CommandLineDriver(root, PROGRAM, (t) => out.push(t), (t) => err.push(t));
  return { login, out, err, run: (...argv: string[]) => driver.run(argv) };
}

describe("login freeai help and option handling", () => {
  test("help login and login freeai --help/-h print the same FreeAI API-key help and exit 0 without calling login", async () => {
    const c = cli();
    const help = await c.run("help", "login");
    expect([help, c.err]).toEqual([0, []]);
    expect(c.out).toHaveLength(1);
    const text = c.out[0]!;
    expect(text).toContain("or an API key\ntyped at a hidden prompt (cheaper-inference, freeai).");
    expect(text).toContain(`${PROGRAM} login freeai`);
    expect(text).toContain("store a FreeAI API key typed at a hidden prompt");
    expect(text).toMatch(/--key\s+enter an API key at a hidden prompt/);
    expect(text).toContain("\nexit codes:\n");
    c.out.length = 0;
    for (const argv of [["login", "freeai", "--help"], ["login", "freeai", "-h"]]) {
      expect([await c.run(...argv), c.err]).toEqual([0, []]);
      expect(c.out.at(-1)).toBe(text);
    }
    expect(c.login.calls).toEqual([]);
  });

  test("login freeai passes the provider and flags to the login port and reports the stored account", async () => {
    const c = cli();
    expect(await c.run("login", "freeai")).toBe(0);
    expect(await c.run("login", "freeai", "--key", "--timeout-seconds", "30")).toBe(0);
    expect(await c.run("login", "freeai", "--timeout-seconds", "1")).toBe(0);
    expect(c.err).toEqual([]);
    expect(c.login.calls).toEqual([
      ["freeai", { manual: false, fresh: false, key: false, timeoutMs: DEFAULT_LOGIN_TIMEOUT_S * 1000 }],
      ["freeai", { manual: false, fresh: false, key: true, timeoutMs: 30_000 }],
      ["freeai", { manual: false, fresh: false, key: false, timeoutMs: 1_000 }],
    ]);
    expect(c.out).toEqual(["signed in to freeai as key-70ae5673 (active account)\n", "signed in to freeai as key-70ae5673 (active account)\n", "signed in to freeai as key-70ae5673 (active account)\n"]);
  });

  test("invalid login freeai options are usage errors (exit 2) and never call login", async () => {
    const c = cli();
    for (const [argv, message] of [
      [["login", "freeai", "--bogus"], "unknown login option --bogus"],
      [["login", "freeai", "extra"], "unknown login option extra"],
      [["login", "freeai", "--timeout-seconds", "0"], "--timeout-seconds needs a positive integer"],
      [["login", "freeai", "--timeout-seconds"], "--timeout-seconds needs a positive integer"],
    ] as const) {
      expect(await c.run(...argv)).toBe(2);
      expect(c.out).toEqual([]);
      const [first, ...rest] = c.err.at(-1)!.split("\n");
      expect(first).toBe(message);
      expect(rest.at(-2)).toBe(`for options, exit codes and examples: ${PROGRAM} help login`);
    }
    expect(c.login.calls).toEqual([]);
  });
});
