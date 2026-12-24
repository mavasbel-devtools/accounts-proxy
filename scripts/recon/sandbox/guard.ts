/**
 * Isolation guard: a metadata fingerprint of the REAL client directories taken before and after a sandboxed run.
 *
 * The sandbox is expected to make these paths unreachable, so any fingerprint change is a failure of the isolation
 * contract and the run is reported as such. Metadata only (path, size, mtime) keeps a multi-gigabyte store cheap to
 * check; a change of content always moves the mtime or size of the file that changed.
 */

import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Fingerprint of one guarded path. */
export interface PathFingerprint {
  readonly path: string;
  readonly exists: boolean;
  readonly hash: string;
  readonly entries: number;
}

/** One path's fingerprint. Directories are walked without crossing filesystems. */
export function fingerprintPath(path: string): PathFingerprint {
  if (!existsSync(path)) {
    return { path, exists: false, hash: "absent", entries: 0 };
  }
  const stat = statSync(path);
  if (!stat.isDirectory()) {
    const digest = createHash("sha256");
    digest.update(readFileSync(path));
    const hash = createHash("sha256").update(`${stat.size}:${stat.mtimeMs}:${digest.digest("hex")}`).digest("hex");
    return { path, exists: true, hash, entries: 1 };
  }
  const rootDevice = stat.dev;
  const records: string[] = [];
  const walk = (current: string, relative: string): void => {
    const stat = lstatSync(current);
    records.push(`${relative}\0${stat.size}\0${stat.mtimeMs}`);
    if (!stat.isDirectory() || stat.dev !== rootDevice) return;
    for (const name of readdirSync(current).sort()) {
      walk(join(current, name), relative === "" ? name : `${relative}/${name}`);
    }
  };
  walk(path, "");
  // Directory traversal order is not stable across calls; sort the (path, size, mtime) records before hashing.
  records.sort();
  return {
    path,
    exists: true,
    hash: createHash("sha256").update(records.join("\n")).digest("hex"),
    entries: records.length,
  };
}

/** Fingerprint every path, keyed by path. Missing paths are recorded as absent. */
export function snapshotPaths(paths: readonly string[]): Record<string, PathFingerprint> {
  const snapshot: Record<string, PathFingerprint> = {};
  for (const path of paths) {
    snapshot[path] = fingerprintPath(path);
  }
  return snapshot;
}

/** Paths whose fingerprint differs between two snapshots, including ones that appeared or vanished. */
export function changedPaths(
  before: Readonly<Record<string, PathFingerprint>>,
  after: Readonly<Record<string, PathFingerprint>>,
): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changed: string[] = [];
  for (const key of [...keys].sort()) {
    const a = before[key];
    const b = after[key];
    if (!a || !b || a.hash !== b.hash || a.exists !== b.exists || a.entries !== b.entries) {
      changed.push(key);
    }
  }
  return changed;
}
