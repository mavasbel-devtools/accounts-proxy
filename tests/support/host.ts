// What this host can provide (2026-11-18). The recon facility reads /proc and drives bubblewrap, so it is Linux-only,
// and mitmproxy is an optional local tool. A test that needs one states it with `test.skipIf`, so a run on any other
// host reports what it did not run instead of failing on a capability the host never had.
export const isLinux: boolean = process.platform === "linux";

export const hasMitmdump: boolean = Bun.which("mitmdump") !== null;
