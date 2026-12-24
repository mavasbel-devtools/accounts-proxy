import { describe, expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { changedPaths, fingerprintPath, snapshotPaths } from "@accounts-proxy/scripts/recon/sandbox/guard.ts";
import { makeTemporary, removeTemporary } from "@accounts-proxy/test-support/temporary.ts";

describe("guard fingerprint", () => {
  test("a missing path is absent and a file hashes its content, size and mtime", () => {
    const root = makeTemporary("guard-file");
    try {
      const missing = join(root, "missing");
      expect(fingerprintPath(missing)).toEqual({ path: missing, exists: false, hash: "absent", entries: 0 });
      const file = join(root, "file");
      writeFileSync(file, "one");
      const first = fingerprintPath(file);
      expect(first.exists).toBe(true);
      expect(first.entries).toBe(1);
      writeFileSync(file, "two");
      expect(fingerprintPath(file).hash).not.toBe(first.hash);
    } finally {
      removeTemporary(root);
    }
  });

  test("a directory walk hashes sorted metadata, follows no symlink and notices additions and changes", () => {
    const root = makeTemporary("guard-dir");
    try {
      const tree = join(root, "tree");
      mkdirSync(join(tree, "b"), { recursive: true });
      writeFileSync(join(tree, "b", "file"), "x");
      symlinkSync(join(root, "outside"), join(tree, "link"));
      const first = fingerprintPath(tree);
      expect(first.entries).toBe(4);
      writeFileSync(join(tree, "a"), "new");
      const second = fingerprintPath(tree);
      expect(second.entries).toBe(5);
      expect(second.hash).not.toBe(first.hash);
    } finally {
      removeTemporary(root);
    }
  });

  test("snapshotPaths and changedPaths report appeared, vanished and changed paths", () => {
    const root = makeTemporary("guard-paths");
    try {
      const a = join(root, "a");
      const b = join(root, "b");
      writeFileSync(a, "a");
      const before = snapshotPaths([a, b]);
      writeFileSync(a, "changed");
      writeFileSync(b, "b");
      const after = snapshotPaths([a, b]);
      expect(changedPaths(before, after)).toEqual([a, b]);
      expect(changedPaths(after, after)).toEqual([]);
    } finally {
      removeTemporary(root);
    }
  });
});
