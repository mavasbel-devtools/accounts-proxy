// Test-tier runner. Usage: bun scripts/gate/run-tests.ts <unit|coverage|e2e|live>
//   unit     — tests/arch, tests/support and every workspace's tests/unit + tests/component
//   coverage — the same set under istanbul instrumentation, then the 100% + completeness gate
//   e2e      — every workspace's tests/e2e (daemons inherit ACCOUNTS_PROXY_E2E_COVERAGE_DIR), then the gate
//   live     — every workspace's tests/live with ACCOUNTS_PROXY_LIVE=1 (real accounts; never part of verify)
// Options:
//   --workspace <packages/x|apps/x>  scopes unit/coverage to one workspace (development aid, not the gate).
//   --match <pattern>                e2e only: passes the pattern to bun test, so only test files whose path matches
//                                    run (for example `e2e --match relay-agy`). A subset run skips the coverage gate;
//                                    the unscoped e2e run stays the gate.
// Exit codes: 0 pass, 1 fail, 3 incomplete (the tier has no test files yet — reported, never treated as a pass).
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { loadMaps, report, scopeMap } from "@accounts-proxy/scripts/gate/coverage-report.ts";
import { applyDeferrals, E2E_DEFERRED } from "@accounts-proxy/scripts/gate/e2e-deferred.ts";
import { repositoryRoot } from "@accounts-proxy/scripts/gate/instrument.ts";

export const INCOMPLETE = 3;
export const E2E_TEST_TIMEOUT_MS = 120_000;

function containsTests(dir: string): boolean {
  if (!existsSync(dir)) return false;
  return readdirSync(dir).some((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? containsTests(full) : entry.endsWith(".test.ts");
  });
}

/** Every `.test.ts` file under the given directories (recursive). */
export function testFiles(dirs: readonly string[]): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith(".test.ts")) found.push(full);
    }
  };
  for (const dir of dirs) walk(dir);
  return found;
}

export function tierDirectories(tiers: readonly string[], includeRoot: boolean): string[] {
  // Root tiers: the architecture gate, the shared test support and the scripts' own unit tests (tooling: run, not
  // coverage-gated — only packages/*/src and apps/*/src are product sources).
  const dirs = includeRoot ? [join(repositoryRoot, "tests", "arch"), join(repositoryRoot, "tests", "support"), join(repositoryRoot, "scripts", "tests", "unit")] : [];
  for (const group of ["packages", "apps"]) {
    const base = join(repositoryRoot, group);
    if (!existsSync(base)) continue;
    for (const workspace of readdirSync(base)) for (const tier of tiers) dirs.push(join(base, workspace, "tests", tier));
  }
  return dirs.filter(containsTests);
}

async function bunTest(args: string[], env: Record<string, string>): Promise<number> {
  const child = Bun.spawn([process.execPath, "test", ...args], {
    cwd: repositoryRoot,
    env: { ...process.env, ...env },
    stdout: "inherit",
    stderr: "inherit",
  });
  return child.exited;
}

function gate(files: string[], outputDirectory: string, label: string): number {
  const failures = report(loadMaps(files), outputDirectory, label);
  for (const failure of failures) console.error(`COVERAGE GATE FAIL — ${failure}`);
  if (failures.length === 0) console.log(`${label}: coverage gate PASS (100% lines/statements/functions/branches, complete)`);
  return failures.length === 0 ? 0 : 1;
}

async function main(mode: string | undefined, workspace: string | undefined, match: string | undefined): Promise<number> {
  const coverageRoot = join(repositoryRoot, "coverage");
  const scoped = (tiers: string[]) =>
    workspace === undefined
      ? tierDirectories(tiers, true)
      : tiers.map((t) => join(repositoryRoot, workspace, "tests", t)).filter(containsTests);
  if (mode === "unit") return bunTest(scoped(["unit", "component"]), {});
  if (mode === "coverage") {
    // A --workspace run is a development aid scoped to one workspace's sources; only the unscoped run is the gate.
    const outDir = workspace === undefined ? join(coverageRoot, "unit") : join(coverageRoot, "scoped", workspace.replaceAll("/", "-"));
    const raw = join(outDir, "raw.json");
    rmSync(outDir, { recursive: true, force: true });
    const code = await bunTest(["--preload", join(import.meta.dir, "unit-coverage-preload.ts"), ...scoped(["unit", "component"])], {
      ACCOUNTS_PROXY_UNIT_COVERAGE_FILE: raw,
    });
    if (code !== 0) return code;
    if (!existsSync(raw)) {
      console.error("COVERAGE GATE FAIL — unit raw coverage file was not written");
      return 1;
    }
    if (workspace === undefined) return gate([raw], outDir, "unit");
    const failures = report(scopeMap(loadMaps([raw]), workspace), outDir, `unit[${workspace}]`, workspace);
    for (const failure of failures) console.error(`COVERAGE GATE FAIL — ${failure}`);
    if (failures.length === 0) console.log(`unit[${workspace}]: scoped coverage PASS (100%, complete)`);
    return failures.length === 0 ? 0 : 1;
  }
  if (mode === "e2e") {
    const dirs = tierDirectories(["e2e"], false);
    if (dirs.length === 0) {
      console.error("E2E INCOMPLETE — no e2e test files exist yet");
      return INCOMPLETE;
    }
    const rawDir = join(coverageRoot, "e2e", "raw");
    rmSync(join(coverageRoot, "e2e"), { recursive: true, force: true });
    // E2E tests spawn real processes (logins and daemons): their one shared 120 s timeout applies both to Bun and to
    // every suite's default. Two workers leave CPU for the spawned daemons on a loaded host; their unique port claims
    // still make the runs hermetic.
    // --match selects test files by path (the subset run); without it every e2e file runs (the gate).
    // Match on the repository-relative path: an absolute path may carry the worktree's own name (feat-relay-agy).
    const selected = match === undefined
      ? dirs
      : testFiles(dirs).filter((file) => relative(repositoryRoot, file).split(sep).join("/").includes(match));
    if (selected.length === 0) {
      console.error(`E2E --match ${match}: no test file path matches`);
      return 1;
    }
    const args = ["--timeout", String(E2E_TEST_TIMEOUT_MS), "--parallel=2", ...selected];
    const code = await bunTest(args, { ACCOUNTS_PROXY_E2E_COVERAGE_DIR: rawDir });
    if (code !== 0) return code;
    if (match !== undefined) {
      console.log(`e2e --match ${match}: ${selected.length} file(s) PASS (coverage gate skipped; the unscoped e2e run is the gate)`);
      return 0;
    }
    const files = existsSync(rawDir) ? readdirSync(rawDir).map((f) => join(rawDir, f)) : [];
    if (files.length === 0) {
      console.error("COVERAGE GATE FAIL — e2e daemons wrote no coverage files");
      return 1;
    }
    // R1 option B: P5-only code is deferred from the e2e-alone gate (listed, printed, stale entries fail).
    const deferred = applyDeferrals(loadMaps(files), E2E_DEFERRED, repositoryRoot);
    for (const note of deferred.notes) console.log(`E2E DEFERRED — ${note}`);
    const failures = [...deferred.problems, ...report(deferred.map, join(coverageRoot, "e2e"), "e2e", undefined, deferred.exemptFiles)];
    for (const failure of failures) console.error(`COVERAGE GATE FAIL — ${failure}`);
    if (failures.length === 0) console.log(`e2e: coverage gate PASS (100% lines/statements/functions/branches, complete; ${deferred.notes.length} P5 deferrals)`);
    return failures.length === 0 ? 0 : 1;
  }
  if (mode === "live") {
    const dirs = tierDirectories(["live"], false);
    if (dirs.length === 0) {
      console.error("LIVE INCOMPLETE — no live test files exist yet");
      return INCOMPLETE;
    }
    return bunTest(dirs, { ACCOUNTS_PROXY_LIVE: "1" });
  }
  console.error("usage: run-tests.ts <unit|coverage|e2e|live> [--workspace <packages/x|apps/x>] [--match <pattern>]");
  return 2;
}

if (import.meta.main) {
  const valueAfter = (flag: string): string | undefined => {
    const at = process.argv.indexOf(flag);
    return at > 0 ? process.argv[at + 1] : undefined;
  };
  process.exit(await main(process.argv[2], valueAfter("--workspace"), valueAfter("--match")));
}
