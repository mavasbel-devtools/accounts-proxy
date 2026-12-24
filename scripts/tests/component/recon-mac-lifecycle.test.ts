import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agyBinary, antigravityRoot, clientById, detectVersion, hasAntigravityBundle } from "@accounts-proxy/scripts/recon/clients.ts";
import { makeTemporary, removeTemporary } from "@accounts-proxy/test-support/temporary.ts";

let root: string | undefined;
const previousRoot = process.env.ACCOUNTS_PROXY_RECON_ANTIGRAVITY_HOME;
const previousAgy = process.env.ACCOUNTS_PROXY_RECON_AGY_BIN;

afterEach(() => {
  if (root !== undefined) removeTemporary(root);
  root = undefined;
  if (previousRoot === undefined) delete process.env.ACCOUNTS_PROXY_RECON_ANTIGRAVITY_HOME;
  else process.env.ACCOUNTS_PROXY_RECON_ANTIGRAVITY_HOME = previousRoot;
  if (previousAgy === undefined) delete process.env.ACCOUNTS_PROXY_RECON_AGY_BIN;
  else process.env.ACCOUNTS_PROXY_RECON_AGY_BIN = previousAgy;
});

function fakeBundle(): string {
  root = makeTemporary("antigravity-bundle");
  const app = join(root, "Antigravity.app");
  mkdirSync(join(app, "Contents", "MacOS"), { recursive: true });
  writeFileSync(join(app, "Contents", "MacOS", "Antigravity"), "#!/bin/sh\n");
  writeFileSync(
    join(app, "Contents", "Info.plist"),
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
      '<plist version="1.0"><dict><key>CFBundleShortVersionString</key><string>2.42.0</string></dict></plist>\n',
  );
  return app;
}

describe("macOS Antigravity discovery", () => {
  test("an explicit bundle override resolves to the real path and is reported as present", () => {
    const app = fakeBundle();
    process.env.ACCOUNTS_PROXY_RECON_ANTIGRAVITY_HOME = app;
    expect(antigravityRoot("darwin")).toBe(app);
    expect(hasAntigravityBundle()).toBe(true);
  });

  test("a missing bundle fails loudly and hasAntigravityBundle is false", () => {
    root = makeTemporary("antigravity-missing");
    process.env.ACCOUNTS_PROXY_RECON_ANTIGRAVITY_HOME = join(root, "missing.app");
    expect(() => antigravityRoot("darwin")).toThrow(/Antigravity IDE not found/);
    expect(hasAntigravityBundle()).toBe(false);
  });

  test("agy resolves from an explicit override, else the macOS local bin", () => {
    root = makeTemporary("agy-bin");
    const ago = join(root, "agy");
    writeFileSync(ago, "#!/bin/sh\n");
    process.env.ACCOUNTS_PROXY_RECON_AGY_BIN = ago;
    expect(agyBinary("darwin")).toBe(ago);
    process.env.ACCOUNTS_PROXY_RECON_AGY_BIN = join(root, "missing");
    expect(() => agyBinary("darwin")).toThrow(/agy CLI not found/);
    delete process.env.ACCOUNTS_PROXY_RECON_AGY_BIN;
    if (process.platform === "darwin") {
      const found = agyBinary("darwin");
      expect(found).toMatch(/agy$/);
    }
  });

  test("the macOS Antigravity client uses Contents/MacOS, Info.plist and mock keychain", () => {
    if (process.platform !== "darwin") return;
    const app = fakeBundle();
    process.env.ACCOUNTS_PROXY_RECON_ANTIGRAVITY_HOME = app;
    const client = clientById("antigravity");
    expect(client.binary.source).toBe(join(app, "Contents", "MacOS", "Antigravity"));
    expect(client.versionManifest?.path).toBe(join(app, "Contents", "Info.plist"));
    expect(client.versionManifest?.format).toBe("plist");
    expect(client.session).toBe(false);
    expect(detectVersion(client)).toBe("2.42.0");
    const args = [...client.defaultCommand];
    expect(args).toContain("--use-mock-keychain");
    expect(args).not.toContain("--ozone-platform=x11");
    expect(args.some((arg) => arg.includes("--user-data-dir=/home/recon/.antigravity/user-data"))).toBe(true);
    expect(client.profileDirs).toContain(".antigravity/user-data");
    expect(client.guards).toContain(join(process.env.HOME ?? "", "Library", "Application Support", "Antigravity"));
  });
});
