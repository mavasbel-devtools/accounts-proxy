// FreeAI composition wiring (Step 5): the provider is wired only when enabled, its catalog source, key login and
// shared gateway adapters use the FreeAI spec and the production hosts; no key answers the built-in list with zero
// upstream requests, and a stored key lists GET /models live.
import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import * as nodeFs from "node:fs/promises";
import { BrowserLauncherPort } from "@accounts-proxy/core/ports/outbound/system.ts";
import { ScriptedTransport, type ScriptedResponse } from "@accounts-proxy/test-support/fakes.ts";
import { makeTemporary, removeTemporary } from "@accounts-proxy/test-support/temporary.ts";
import { ShutdownSignal } from "@accounts-proxy/proxy/adapters/inbound/server.ts";
import { buildCli, PRODUCTION_LOCK, runCli, type ContainerOptions } from "@accounts-proxy/proxy/composition/container.ts";

let home: string | undefined;
afterEach(() => {
  if (home !== undefined) removeTemporary(home);
  home = undefined;
});

class NoBrowser extends BrowserLauncherPort {
  async open(): Promise<void> {}
}

class NeverSignal extends ShutdownSignal {
  wait(): Promise<string> {
    return new Promise(() => {});
  }
}

const LIVE = JSON.stringify({
  object: "list",
  data: [
    {
      id: "auto/coding:free",
      object: "model",
      created: 1700000000,
      owned_by: "freeai",
      name: "Auto Coding",
      description: "Code, tests and debugging",
      free: true,
      context_length: 128000,
      max_output_tokens: 16000,
      capabilities: { tool_calling: true, reasoning: false, vision: true, structured_output: true, streaming: true },
    },
    { id: "paid/model", object: "model", created: 1700000000, owned_by: "vendor", name: "Paid", free: false, context_length: 200000 },
  ],
});

const json = (body: string): ScriptedResponse => ({ status: 200, headers: { "content-type": "application/json" }, body });

function options(transport: ScriptedTransport, stdin: PassThrough = new PassThrough()) {
  home = makeTemporary("proxy-freeai");
  const out: string[] = [];
  const err: string[] = [];
  const opts: ContainerOptions = {
    home,
    accounts: { path: join(home, "accounts.json"), fs: nodeFs },
    out: (t) => out.push(t),
    err: (t) => err.push(t),
    stdin,
    stdout: new PassThrough(),
    transport,
    browser: new NoBrowser(),
    shutdown: new NeverSignal(),
    lock: PRODUCTION_LOCK,
    seams: {},
    listenHost: "127.0.0.1",
    entry: ["/usr/bin/bun", "/app/cli.ts"],
  };
  return { opts, out, err };
}

const KEY = "freeai-test-key";
const TOKEN = "providers:\n  freeai: {enabled: true}\n";

describe("FreeAI composition root", () => {
  test("enabled without a key lists the built-in models as static with zero upstream requests", async () => {
    const transport = new ScriptedTransport(() => ({ status: 500, body: "unexpected" }));
    const { opts, out, err } = options(transport);
    writeFileSync(join(home!, "proxy.yaml"), TOKEN);
    expect(await runCli(["models", "freeai"], opts)).toBe(0);
    expect(err).toEqual([]);
    expect(out).toEqual([
      "# freeai: 3 models (built-in list)\n",
      "freeai/auto/coding:free  auto/coding:free  context 128000\n",
      "freeai/auto/chat:free  auto/chat:free  context 128000\n",
      "freeai/auto/reasoning:free  auto/reasoning:free  context 128000\n",
    ]);
    expect(transport.requests).toEqual([]);
  });

  test("login freeai checks GET /models with the hidden key, stores the account, and the live list uses it", async () => {
    const stdin = new PassThrough();
    const transport = new ScriptedTransport(() => json(LIVE));
    const { opts, out, err } = options(transport, stdin);
    writeFileSync(join(home!, "proxy.yaml"), TOKEN);
    stdin.write(`${KEY}\n`);
    expect(await runCli(["login", "freeai"], opts)).toBe(0);
    expect(err).toEqual([]);
    expect(out.at(-1)).toBe("signed in to freeai as key-70ae5673 (active account)\n");
    expect(JSON.parse(readFileSync(join(home!, "accounts.json"), "utf8"))).toEqual({
      schema: "accounts-proxy/accounts/1",
      providers: { freeai: { accounts: [{ provider: "freeai", id: "key-70ae5673", label: "key-70ae5673", data: { apiKey: KEY } }], activeId: "key-70ae5673" } },
    });
    expect(await runCli(["models", "freeai"], opts)).toBe(0);
    expect(out.slice(-2)).toEqual(["# freeai: 1 models (live catalog)\n", "freeai/auto/coding:free  Auto Coding  context 128000 / output 16000\n"]);
    expect(transport.requests.map((r) => [r.method, r.url, r.headers["authorization"], r.headers["accept"]])).toEqual([
      ["GET", "https://www.freeai.com/api/v1/models", `Bearer ${KEY}`, "application/json"],
      ["GET", "https://www.freeai.com/api/v1/models", `Bearer ${KEY}`, "application/json"],
    ]);
  });

  test("a disabled freeai has no login client and never calls upstream", async () => {
    const transport = new ScriptedTransport(() => ({ status: 200, body: LIVE }));
    const { opts, err } = options(transport);
    writeFileSync(join(home!, "proxy.yaml"), "providers: {}\n");
    expect(await runCli(["login", "freeai"], opts)).toBe(1);
    expect(err).toEqual(["error: freeai is disabled; enable it with enabled: true in proxy.yaml\n"]);
    expect(transport.requests).toEqual([]);
  });

  test("buildCli exposes the wired freeai provider only when enabled", async () => {
    const transport = new ScriptedTransport(() => ({ status: 200, body: LIVE }));
    const { opts } = options(transport);
    writeFileSync(join(home!, "proxy.yaml"), TOKEN);
    const enabled = await buildCli(opts);
    expect(enabled.config.providers.freeai.enabled).toBe(true);
    await enabled.closeLogs();
    removeTemporary(home!);
    home = undefined;
    const disabled = options(transport);
    writeFileSync(join(home!, "proxy.yaml"), "providers: {}\n");
    const off = await buildCli(disabled.opts);
    expect(off.config.providers.freeai.enabled).toBe(false);
    await off.closeLogs();
  });
});
