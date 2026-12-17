// Minimal in-repo mutation runner (plan 2026-12-13-19-51-relay-agy-amendment A2).
//
// Contract:
//   - inputs: --workspace <packages/x|apps/x> | --files <a,b,…>, --tier unit|e2e, --timeout-ms <n> (default 120000),
//     --report <path>, --cache <dir>, --jobs <n> (default 1); --check-report <path>; self-check `self-test`.
//   - jobs (plan amendment A14): n workers classify mutants in parallel; each worker's mutated source is its own
//     file, so parallel runs never share one. Verdicts are appended to `mutants-<digest>.results.json` under the
//     cache as soon as they are known (atomic temp + rename, written serially by this process), and a re-run skips
//     every mutant recorded there: a run interrupted by a host restart continues where it stopped.
//   - operators (fixed, deterministic order): === ↔ !==, < ↔ <=, > ↔ >=, && ↔ ||, true ↔ false.
//     One mutant per node; id `<relative path>:<node start offset>:<replacement operator>`.
//   - a mutant's file text is served through a generated Bun plugin preload that remaps only that absolute path
//     (`onLoad` with an exact-path filter, contents = the mutated source). Source files are never written.
//   - classification: compile-error (Bun.Transpiler rejects the mutated text; excluded from scoring, reported),
//     no-coverage (the node's line is not covered by a first instrumented baseline run of the same tier and scope),
//     timeout (counted as killed), killed (test run exits non-zero), survived (test run exits 0).
//     score = (killed + timeout) / (killed + timeout + survived + no-coverage) × 100.
//   - a line may carry `// mutation-ignore <id>: <equivalence proof>`; the id is the repo-relative
//     `<path>:<offset>:<operator>` the runner prints for the mutant, so markers do not depend on the checkout; the
//     proof must be non-empty, and the
//     survivor is listed in the report's survivor register with its proof.
//   - scope lock: sha256 over the sorted `path + content` list of the locked sources, printed in the report and its
//     table; --check-report re-derives it and exits 1 on drift, a missing report, or a survivor without proof.
//   - report: atomic write (temp + rename) at the end of a run; JSON plus a one-line verdict. The mutant list is
//     cached under plan scratch, keyed by the scope digest.
//
// Exit codes: 0 pass (score 100, every survivor proven), 1 fail, 2 usage error, 3 self-test failure.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import ts from "typescript";
import { createCoverageMap, type CoverageMap, type CoverageMapData } from "istanbul-lib-coverage";
import { repositoryRoot } from "@accounts-proxy/scripts/gate/instrument.ts";

export const REPORT_SCHEMA = "accounts-proxy/mutation-report/1";
export const DEFAULT_TIMEOUT_MS = 120_000;
const COVERAGE_PRELOAD = join(import.meta.dir, "unit-coverage-preload.ts");
/**
 * Exported to every child of the test run: the generated remap preload that serves the mutant's source. The unit tier
 * loads it directly; the e2e tier passes it on to the daemons `tests/support/e2e/proxy-process.ts` spawns (A15), so the
 * process that executes the provider loads the mutated file too.
 */
export const MUTATION_PRELOAD_ENV = "ACCOUNTS_PROXY_MUTATION_PRELOAD";

export type Tier = "unit" | "e2e";
export type MutantOutcome = "killed" | "timeout" | "survived" | "no-coverage" | "compile-error" | "ignored";

export type Mutant = {
  readonly id: string;
  readonly file: string;
  readonly line: number;
  readonly start: number;
  readonly end: number;
  readonly replacement: string;
  readonly source: string;
};

export type ClassifiedMutant = { readonly mutant: Mutant; readonly outcome: MutantOutcome; readonly proof?: string };

export type MutationSummary = {
  readonly mutants: number;
  readonly killed: number;
  readonly timeout: number;
  readonly survived: number;
  readonly noCoverage: number;
  readonly compileError: number;
  readonly ignored: number;
  readonly score: number;
};

export type MutationReport = {
  readonly schema: typeof REPORT_SCHEMA;
  readonly tier: Tier;
  readonly scope: { readonly workspace?: string; readonly files: readonly string[]; readonly digest: string };
  readonly timeoutMs: number;
  readonly summary: MutationSummary;
  readonly scopeLock: readonly { readonly path: string; readonly sha256: string }[];
  readonly mutants: readonly {
    readonly id: string;
    readonly file: string;
    readonly line: number;
    readonly operator: string;
    readonly outcome: MutantOutcome;
    readonly proof?: string;
  }[];
  readonly survivors: readonly { readonly id: string; readonly proof: string }[];
};

const isBooleanNode = (node: ts.Node): boolean => node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword;

const BINARY_REPLACEMENTS: readonly (readonly [ts.SyntaxKind, string])[] = [
  [ts.SyntaxKind.EqualsEqualsEqualsToken, "!=="],
  [ts.SyntaxKind.ExclamationEqualsEqualsToken, "==="],
  [ts.SyntaxKind.LessThanToken, "<="],
  [ts.SyntaxKind.LessThanEqualsToken, "<"],
  [ts.SyntaxKind.GreaterThanToken, ">="],
  [ts.SyntaxKind.GreaterThanEqualsToken, ">"],
  [ts.SyntaxKind.AmpersandAmpersandToken, "||"],
  [ts.SyntaxKind.BarBarToken, "&&"],
];

/** Every mutant of one source text, in deterministic order (source position, then operator table order). */
export function collectMutants(file: string, text: string): Mutant[] {
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: { start: number; end: number; replacement: string }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node)) {
      const pair = BINARY_REPLACEMENTS.find(([kind]) => kind === node.operatorToken.kind);
      if (pair !== undefined) found.push({ start: node.operatorToken.getStart(sourceFile), end: node.operatorToken.getEnd(), replacement: pair[1] });
    } else if (isBooleanNode(node) && !(node.parent !== undefined && ts.isLiteralTypeNode(node.parent))) {
      found.push({ start: node.getStart(sourceFile), end: node.getEnd(), replacement: node.kind === ts.SyntaxKind.TrueKeyword ? "false" : "true" });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  found.sort((a, b) => a.start - b.start || a.end - b.end);
  return found.map((entry) => ({
    id: `${posix(file)}:${entry.start}:${entry.replacement}`,
    file,
    line: sourceFile.getLineAndCharacterOfPosition(entry.start).line + 1,
    start: entry.start,
    end: entry.end,
    replacement: entry.replacement,
    source: `${text.slice(0, entry.start)}${entry.replacement}${text.slice(entry.end)}`,
  }));
}

/** The compile-error rule: a mutated text Bun refuses to transpile is excluded from scoring. */
export function transpileError(text: string): string | undefined {
  try {
    new Bun.Transpiler({ loader: "ts" }).transformSync(text);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * The inline-ignore rule. A line carrying `// mutation-ignore <id>: <proof>` for this exact mutant returns its
 * proof; an empty proof is a contract violation (`empty: true`).
 */
export function parseIgnore(line: string, id: string): { proof: string; empty: boolean } | undefined {
  const marker = `// mutation-ignore ${id}:`;
  const at = line.indexOf(marker);
  if (at === -1) return undefined;
  const proof = line.slice(at + marker.length).trim();
  return { proof, empty: proof === "" };
}

export type TestResult = "pass" | "fail" | "timeout";

export type MutationDeps = {
  /** Runs the tier's tests once; a mutated source is served through the generated preload. */
  readonly runTests: (mutant: Mutant, timeoutMs: number) => Promise<TestResult>;
  /** The baseline instrumented coverage of the same tier and scope. */
  readonly coveredLines: ReadonlyMap<string, ReadonlySet<number>>;
};

/** One mutant's verdict: compile-error, ignore, no-coverage or a test run. */
async function classifyOne(mutant: Mutant, deps: MutationDeps, timeoutMs: number): Promise<ClassifiedMutant> {
  if (transpileError(mutant.source) !== undefined) return { mutant, outcome: "compile-error" };
  const ignored = parseIgnore(lineOf(mutant), mutant.id);
  if (ignored !== undefined) {
    if (ignored.empty) throw new Error(`${mutant.id}: mutation-ignore needs a non-empty equivalence proof`);
    return { mutant, outcome: "ignored", proof: ignored.proof };
  }
  if (!(deps.coveredLines.get(mutant.file)?.has(mutant.line) ?? false)) return { mutant, outcome: "no-coverage" };
  const result = await deps.runTests(mutant, timeoutMs);
  return { mutant, outcome: result === "pass" ? "survived" : result === "timeout" ? "timeout" : "killed" };
}

/** Classifies every mutant sequentially (one test process at a time keeps the run hermetic and deterministic). */
export async function classifyMutants(mutants: readonly Mutant[], deps: MutationDeps, timeoutMs: number): Promise<ClassifiedMutant[]> {
  const out: ClassifiedMutant[] = [];
  for (const mutant of mutants) out.push(await classifyOne(mutant, deps, timeoutMs));
  return out;
}

/** A recorded verdict, as the resume journal stores it: what a re-run needs and nothing else. */
export type RecordedVerdict = { readonly outcome: MutantOutcome; readonly proof?: string };
export type VerdictJournal = Readonly<Record<string, RecordedVerdict>>;

/** Reads the resume journal; absent is empty, unreadable is an error naming the file (never a silent restart). */
export function readJournal(path: string): VerdictJournal {
  if (!existsSync(path)) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`mutation: unreadable resume journal ${path}: ${String(error)}`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`mutation: resume journal ${path} is not an object`);
  return parsed as VerdictJournal;
}

/** Atomic journal write: a temp file beside the target, then one rename. */
export function writeJournal(path: string, journal: VerdictJournal): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(temp, `${JSON.stringify(journal, null, 2)}\n`);
  renameSync(temp, path);
}

/**
 * Classifies every mutant with `jobs` workers and a resume journal. A mutant already in the journal keeps its
 * recorded verdict and is not run again; every new verdict is written to the journal before the next one is taken.
 * The result keeps the input order, so the report is identical to a sequential run.
 */
export async function classifyWithResume(
  mutants: readonly Mutant[],
  deps: MutationDeps,
  timeoutMs: number,
  jobs: number,
  journalPath: string,
): Promise<{ readonly classified: readonly ClassifiedMutant[]; readonly recorded: number }> {
  const journal: Record<string, RecordedVerdict> = { ...readJournal(journalPath) };
  const out: (ClassifiedMutant | undefined)[] = new Array(mutants.length);
  let recorded = 0;
  const pending: Mutant[] = [];
  mutants.forEach((mutant, index) => {
    const known = journal[mutant.id];
    if (known !== undefined) {
      out[index] = { mutant, outcome: known.outcome, ...(known.proof !== undefined ? { proof: known.proof } : {}) };
      recorded += 1;
    } else pending.push(mutant);
  });
  const indexOf = new Map(mutants.map((mutant, index) => [mutant.id, index] as const));
  // One writer at a time: worker verdicts are queued through this chain, so no two renames race.
  let writing: Promise<void> = Promise.resolve();
  const record = (classified: ClassifiedMutant): Promise<void> => {
    journal[classified.mutant.id] = { outcome: classified.outcome, ...(classified.proof !== undefined ? { proof: classified.proof } : {}) };
    writing = writing.then(() => writeJournal(journalPath, journal));
    return writing;
  };
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next++;
      const mutant = pending[index];
      if (mutant === undefined) return;
      const classified = await classifyOne(mutant, deps, timeoutMs);
      await record(classified);
      out[indexOf.get(mutant.id)!] = classified;
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, pending.length)) }, worker));
  await writing;
  return { classified: mutants.map((_, index) => out[index]!), recorded };
}

function lineOf(mutant: Mutant): string {
  const lines = readFileSync(mutant.file, "utf8").split("\n");
  return lines[mutant.line - 1] ?? "";
}

/** score = (killed + timeout) / (killed + timeout + survived + no-coverage) × 100. */
export function summarize(classified: readonly ClassifiedMutant[]): MutationSummary {
  const count = (outcome: MutantOutcome) => classified.filter((entry) => entry.outcome === outcome).length;
  const killed = count("killed");
  const timeout = count("timeout");
  const survived = count("survived");
  const noCoverage = count("no-coverage");
  const denominator = killed + timeout + survived + noCoverage;
  return {
    mutants: classified.length,
    killed,
    timeout,
    survived,
    noCoverage,
    compileError: count("compile-error"),
    ignored: count("ignored"),
    score: denominator === 0 ? 100 : ((killed + timeout) / denominator) * 100,
  };
}

export type Scope = {
  readonly workspace?: string;
  readonly files: readonly string[];
  readonly digest: string;
  readonly lock: readonly { readonly path: string; readonly sha256: string }[];
};

const posix = (path: string): string => relative(repositoryRoot, path).split(sep).join("/");

/** The scope lock: sha256 over the sorted `path + content` list, plus each file's own digest. */
export function scopeOf(files: readonly string[], workspace?: string): Scope {
  const sorted = [...new Set(files.map((file) => resolve(file)))].sort((a, b) => posix(a).localeCompare(posix(b)));
  const hash = createHash("sha256");
  const lock = sorted.map((file) => {
    const content = readFileSync(file);
    hash.update(posix(file));
    hash.update("\0");
    hash.update(content);
    hash.update("\0");
    return { path: posix(file), sha256: createHash("sha256").update(content).digest("hex") };
  });
  return { ...(workspace !== undefined ? { workspace } : {}), files: sorted, digest: hash.digest("hex"), lock };
}

export function buildReport(
  tier: Tier,
  scope: Scope,
  classified: readonly ClassifiedMutant[],
  timeoutMs: number,
): MutationReport {
  return {
    schema: REPORT_SCHEMA,
    tier,
    scope: { ...(scope.workspace !== undefined ? { workspace: scope.workspace } : {}), files: scope.files.map(posix), digest: scope.digest },
    timeoutMs,
    summary: summarize(classified),
    scopeLock: scope.lock,
    mutants: classified.map((entry) => ({
      id: entry.mutant.id,
      file: entry.mutant.file,
      line: entry.mutant.line,
      operator: entry.mutant.replacement,
      outcome: entry.outcome,
      ...(entry.proof !== undefined ? { proof: entry.proof } : {}),
    })),
    survivors: classified
      .filter((entry) => entry.outcome === "ignored")
      .map((entry) => ({ id: entry.mutant.id, proof: entry.proof ?? "" })),
  };
}

/** Atomic write: a temp file beside the target, then one rename. */
export function writeReport(path: string, report: MutationReport): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp-${process.pid}`;
  writeFileSync(temp, `${JSON.stringify(report, null, 2)}\n`);
  renameSync(temp, path);
}

export function verdictLine(report: MutationReport): string {
  const label = report.scope.workspace ?? `${report.scope.files.length} files`;
  const s = report.summary;
  return `MUTATION ${report.tier}[${label}]: score ${s.score.toFixed(2)}% killed=${s.killed} timeout=${s.timeout} survived=${s.survived} no-coverage=${s.noCoverage} compile-error=${s.compileError} ignored=${s.ignored}`;
}

export type CheckResult = { readonly ok: boolean; readonly message: string };

/** Re-derives the scope digest and checks the survivor register; any drift, missing report or unproven survivor fails. */
export function checkReport(path: string): CheckResult {
  if (!existsSync(path)) return { ok: false, message: `check-report: missing report ${path}` };
  let report: MutationReport;
  try {
    report = JSON.parse(readFileSync(path, "utf8")) as MutationReport;
  } catch (error) {
    return { ok: false, message: `check-report: unreadable report ${path}: ${String(error)}` };
  }
  if (report.schema !== REPORT_SCHEMA || report.scope === undefined || !Array.isArray(report.scope.files)) {
    return { ok: false, message: `check-report: ${path} is not a ${REPORT_SCHEMA} report` };
  }
  const currentFiles = report.scope.workspace !== undefined ? workspaceFiles(report.scope.workspace) : report.scope.files.map((file) => resolve(repositoryRoot, file));
  const missing = currentFiles.filter((file) => !existsSync(file));
  if (missing.length > 0) return { ok: false, message: `check-report: scope drift, missing file(s): ${missing.map(posix).join(", ")}` };
  const current = scopeOf(currentFiles, report.scope.workspace);
  if (current.digest !== report.scope.digest) {
    return { ok: false, message: `check-report: scope drift, digest ${report.scope.digest} -> ${current.digest}` };
  }
  const unproven = (report.survivors ?? []).filter((entry) => entry.proof.trim() === "");
  if (unproven.length > 0) return { ok: false, message: `check-report: survivor(s) without an equivalence proof: ${unproven.map((entry) => entry.id).join(", ")}` };
  return { ok: true, message: `check-report: ${path} scope ${current.digest} is current` };
}

/** Every `.ts` source of one workspace, sorted (`.d.ts` declared-only files carry no runtime code). */
export function workspaceFiles(workspace: string): string[] {
  const base = join(repositoryRoot, workspace, "src");
  const found: string[] = [];
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (full.endsWith(".ts") && !full.endsWith(".d.ts")) found.push(full);
    }
  };
  walk(base);
  return found.sort((a, b) => posix(a).localeCompare(posix(b)));
}

function ownerWorkspace(file: string): string | undefined {
  const parts = posix(file).split("/");
  return parts.length >= 3 && (parts[0] === "packages" || parts[0] === "apps") ? `${parts[0]}/${parts[1]}` : undefined;
}

function tierDirectories(workspaces: readonly string[], tier: Tier): string[] {
  const tiers = tier === "unit" ? ["unit", "component"] : ["e2e"];
  return workspaces.flatMap((workspace) => tiers.map((name) => join(repositoryRoot, workspace, "tests", name))).filter(hasTests);
}

function hasTests(dir: string): boolean {
  if (!existsSync(dir)) return false;
  return readdirSync(dir).some((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? hasTests(full) : entry.endsWith(".test.ts");
  });
}

function mergeRawCoverage(files: readonly string[]): CoverageMap {
  const map = createCoverageMap({});
  for (const file of files) map.merge(JSON.parse(readFileSync(file, "utf8")) as CoverageMapData);
  return map;
}

function coveredLineMap(map: CoverageMap): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  for (const file of map.files()) {
    // Statement ranges, not getLineCoverage(): istanbul's line map keeps only statement start lines, which would
    // misreport a node on an interior line of a multi-line expression as uncovered.
    const data = map.fileCoverageFor(file).data;
    const covered = new Set<number>();
    for (const [id, statement] of Object.entries(data.statementMap)) {
      if ((data.s[id] ?? 0) > 0) for (let line = statement.start.line; line <= statement.end.line; line += 1) covered.add(line);
    }
    out.set(resolve(file), covered);
  }
  return out;
}

/** The first instrumented baseline run of the same tier and scope; its coverage decides no-coverage mutants. */
async function baselineCoverage(cache: string, testDirs: readonly string[], tier: Tier): Promise<Map<string, Set<number>>> {
  mkdirSync(cache, { recursive: true });
  if (tier === "unit") {
    const raw = join(cache, "baseline-unit.json");
    rmSync(raw, { force: true });
    const child = Bun.spawn([process.execPath, "test", "--preload", COVERAGE_PRELOAD, ...testDirs], {
      cwd: repositoryRoot,
      env: { ...process.env, ACCOUNTS_PROXY_UNIT_COVERAGE_FILE: raw },
      stdout: "ignore",
      stderr: "ignore",
    });
    if ((await child.exited) !== 0) throw new Error("mutation: baseline unit run failed; fix the tests before mutating");
    if (!existsSync(raw)) throw new Error("mutation: baseline unit run wrote no coverage");
    return coveredLineMap(mergeRawCoverage([raw]));
  }
  const rawDir = join(cache, "baseline-e2e");
  rmSync(rawDir, { recursive: true, force: true });
  mkdirSync(rawDir, { recursive: true });
  const child = Bun.spawn([process.execPath, "test", ...testDirs], {
    cwd: repositoryRoot,
    env: { ...process.env, ACCOUNTS_PROXY_E2E_COVERAGE_DIR: rawDir },
    stdout: "ignore",
    stderr: "ignore",
  });
  if ((await child.exited) !== 0) throw new Error("mutation: baseline e2e run failed; fix the tests before mutating");
  const raws = existsSync(rawDir) ? readdirSync(rawDir).filter((name) => name.endsWith(".json")).map((name) => join(rawDir, name)) : [];
  if (raws.length === 0) throw new Error("mutation: baseline e2e run wrote no coverage");
  return coveredLineMap(mergeRawCoverage(raws));
}

/** Writes the generated preload that serves one mutated file, never touching the source tree. */
export function writePreload(cache: string): string {
  mkdirSync(cache, { recursive: true });
  const path = join(cache, "mutation-preload.ts");
  writeFileSync(
    path,
    [
      "// Generated by scripts/gate/mutation.ts; serves one mutated file in memory.",
      "const target = process.env.ACCOUNTS_PROXY_MUTATION_TARGET;",
      "const source = process.env.ACCOUNTS_PROXY_MUTATION_SOURCE;",
      'if (target === undefined || source === undefined) throw new Error("mutation preload: missing target/source");',
      'const escaped = target.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&");',
      "Bun.plugin({",
      '  name: "mutation-remap",',
      "  setup(build) {",
      "    build.onLoad({ filter: new RegExp(`^${escaped}$`) }, async () => ({ contents: await Bun.file(source).text(), loader: \"ts\" }));",
      "  },",
      "});",
      "",
    ].join("\n"),
  );
  return path;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  if (args[0] === "self-test") return await selfTest();
  const at = (flag: string): string | undefined => {
    const index = args.indexOf(flag);
    return index === -1 ? undefined : args[index + 1];
  };
  const checkPath = at("--check-report");
  if (checkPath !== undefined) {
    const result = checkReport(resolve(checkPath));
    if (result.ok) console.log(result.message);
    else console.error(result.message);
    return result.ok ? 0 : 1;
  }
  const workspace = at("--workspace");
  const filesArg = at("--files");
  const tier = (at("--tier") ?? "unit") as Tier;
  const timeoutMs = Number(at("--timeout-ms") ?? DEFAULT_TIMEOUT_MS);
  const reportPath = at("--report");
  const jobs = Number(at("--jobs") ?? "1");
  const cache = resolve(at("--cache") ?? join(repositoryRoot, "coverage", "mutation"));
  if ((workspace === undefined) === (filesArg === undefined) || (tier !== "unit" && tier !== "e2e") || !Number.isFinite(timeoutMs) || timeoutMs <= 0 || !Number.isInteger(jobs) || jobs < 1) {
    console.error("usage: bun scripts/gate/mutation.ts (--workspace <packages/x|apps/x> | --files <a,b,...>) [--tier unit|e2e] [--timeout-ms <n>] [--report <path>] [--cache <dir>] [--jobs <n>]");
    console.error("       bun scripts/gate/mutation.ts --check-report <path>");
    console.error("       bun scripts/gate/mutation.ts self-test");
    return 2;
  }
  const files = workspace !== undefined ? workspaceFiles(workspace) : filesArg!.split(",").map((file) => resolve(file));
  if (files.length === 0) {
    console.error("mutation: no source files in scope");
    return 1;
  }
  const missing = files.filter((file) => !existsSync(file));
  if (missing.length > 0) {
    console.error(`mutation: missing source file(s): ${missing.join(", ")}`);
    return 1;
  }
  const scope = scopeOf(files, workspace);
  const workspaces = [...new Set(files.map(ownerWorkspace).filter((name): name is string => name !== undefined))];
  const testDirs = tierDirectories(workspaces, tier);
  if (testDirs.length === 0) {
    console.error(`mutation: no ${tier} tests found for ${workspaces.join(", ")}`);
    return 1;
  }
  const mutantCache = join(cache, `mutants-${scope.digest}.json`);
  let mutants: Mutant[];
  if (existsSync(mutantCache)) {
    mutants = JSON.parse(readFileSync(mutantCache, "utf8")) as Mutant[];
  } else {
    mutants = scope.files.flatMap((file) => collectMutants(file, readFileSync(file, "utf8")));
    mkdirSync(cache, { recursive: true });
    writeFileSync(mutantCache, `${JSON.stringify(mutants)}\n`);
  }
  console.log(`mutation: scope ${scope.files.length} file(s), digest ${scope.digest}, ${mutants.length} mutant(s), tier ${tier}`);
  console.log(`mutation: baseline ${tier} coverage over ${testDirs.length} test director${testDirs.length === 1 ? "y" : "ies"}`);
  const coveredLines = await baselineCoverage(cache, testDirs, tier);
  const preload = writePreload(cache);
  const runTests = async (mutant: Mutant, limit: number): Promise<TestResult> => {
    const source = join(cache, `mutant-${createHash("sha256").update(mutant.id).digest("hex").slice(0, 16)}.ts`);
    writeFileSync(source, mutant.source);
    const child = Bun.spawn([process.execPath, "test", "--preload", preload, ...testDirs], {
      cwd: repositoryRoot,
      env: { ...process.env, [MUTATION_PRELOAD_ENV]: preload, ACCOUNTS_PROXY_MUTATION_TARGET: mutant.file, ACCOUNTS_PROXY_MUTATION_SOURCE: source },
      stdout: "ignore",
      stderr: "ignore",
      timeout: limit,
      killSignal: "SIGKILL",
    });
    const code = await child.exited;
    return child.signalCode !== null ? "timeout" : code === 0 ? "pass" : "fail";
  };
  const journalPath = join(cache, `mutants-${scope.digest}.results.json`);
  const resumed = Object.keys(readJournal(journalPath)).length;
  console.log(`mutation: ${jobs} worker(s), resume journal ${journalPath}${resumed > 0 ? ` (${resumed}/${mutants.length} recorded)` : ""}`);
  const { classified, recorded } = await classifyWithResume(mutants, { runTests, coveredLines }, timeoutMs, jobs, journalPath);
  console.log(`mutation: ${recorded} mutant(s) resumed from the journal, ${mutants.length - recorded} classified now`);
  const report = buildReport(tier, scope, classified, timeoutMs);
  if (reportPath !== undefined) writeReport(resolve(reportPath), report);
  console.log(verdictLine(report));
  const survivors = report.mutants.filter((entry) => entry.outcome === "survived");
  for (const survivor of survivors) console.error(`MUTATION SURVIVED — ${survivor.id}`);
  for (const ignored of report.survivors) console.log(`MUTATION IGNORED — ${ignored.id} (proof: ${ignored.proof})`);
  return report.summary.score === 100 && survivors.length === 0 ? 0 : 1;
}

/** Runs the runner against its own fixtures (the six negatives of amendment A2 plus the positive cases). */
export async function selfTest(): Promise<number> {
  const scratch = resolve(process.env.ACCOUNTS_PROXY_MUTATION_SELFTEST ?? join(repositoryRoot, "coverage", "mutation-selftest"));
  rmSync(scratch, { recursive: true, force: true });
  mkdirSync(scratch, { recursive: true });
  const fixture = join(repositoryRoot, "scripts/gate/fixtures/mutation/fixture-src.ts");
  const checks: [string, boolean][] = [];
  const check = (name: string, ok: boolean): void => {
    checks.push([name, ok]);
    console.log(`${ok ? "ok" : "FAIL"} ${name}`);
  };
  const text = readFileSync(fixture, "utf8");
  const mutants = collectMutants(fixture, text);

  check("operators are collected in deterministic source order", mutants.length > 0 && mutants.every((mutant, index) => index === 0 || mutants[index - 1]!.start <= mutant.start));
  check("every replacement is one of the fixed operator table", mutants.every((mutant) => ["!==", "===", "<", "<=", ">", ">=", "&&", "||", "true", "false"].includes(mutant.replacement)));
  check("mutant ids are <repo-relative path>:<offset>:<operator>", mutants.every((mutant) => mutant.id === `${posix(mutant.file)}:${mutant.start}:${mutant.replacement}`) && mutants.every((mutant) => !mutant.id.startsWith("/")));

  const coveredLines = new Map([[resolve(fixture), new Set([mutants[0]!.line])]]);
  const alwaysPass = async (): Promise<TestResult> => "pass";
  const survives = await classifyMutants([mutants[0]!], { runTests: alwaysPass, coveredLines }, 1000);
  check("a passing test run is a survivor", survives[0]?.outcome === "survived");

  const uncovered = mutants.find((mutant) => mutant.line !== mutants[0]!.line)!;
  const noCoverage = await classifyMutants([uncovered], { runTests: alwaysPass, coveredLines }, 1000);
  check("a mutant on an uncovered line is no-coverage", noCoverage[0]?.outcome === "no-coverage");

  const alwaysFail = async (): Promise<TestResult> => "fail";
  const killed = await classifyMutants([mutants[0]!], { runTests: alwaysFail, coveredLines }, 1000);
  check("a failing test run is killed", killed[0]?.outcome === "killed");

  const alwaysTimeout = async (): Promise<TestResult> => "timeout";
  const timedOut = await classifyMutants([mutants[0]!], { runTests: alwaysTimeout, coveredLines }, 1000);
  check("a timeout is classified as timeout (killed in the score)", timedOut[0]?.outcome === "timeout");
  const timeoutSummary = summarize([...timedOut, ...killed, ...survives]);
  check("score counts timeout as killed: (1+1)/(1+1+1) = 66.67", Math.abs(timeoutSummary.score - (2 / 3) * 100) < 1e-9);

  const broken = { ...mutants[0]!, id: `${mutants[0]!.file}:0:broken`, source: "export const broken = ;" };
  const compileError = await classifyMutants([broken], { runTests: alwaysFail, coveredLines }, 1000);
  check("a syntactically invalid mutant is compile-error and excluded from scoring", compileError[0]?.outcome === "compile-error" && summarize(compileError).score === 100);

  const ignoreFile = join(scratch, "fixture-ignore.ts");
  const ignoreSource = `export function pick(value: boolean): number {\n  return value === true ? 1 : 0; // mutation-ignore __ID__: ternary branches are equivalent here\n}\n`;
  const ignoreMutants = collectMutants(ignoreFile, ignoreSource);
  const booleanMutant = ignoreMutants.find((mutant) => mutant.replacement === "false");
  if (booleanMutant === undefined) {
    check("the ignore fixture declares a boolean mutant", false);
  } else {
    writeFileSync(ignoreFile, ignoreSource.replace("__ID__", booleanMutant.id));
    const ignored = await classifyMutants([booleanMutant], { runTests: alwaysFail, coveredLines: new Map([[resolve(ignoreFile), new Set([booleanMutant.line])]]) }, 1000);
    check("a proven ignore is registered as ignored with its proof", ignored[0]?.outcome === "ignored" && (ignored[0]?.proof ?? "").includes("ternary branches"));
    const emptyFile = join(scratch, "fixture-ignore-empty.ts");
    writeFileSync(emptyFile, `export const value = true; // mutation-ignore ${collectMutants(emptyFile, "export const value = true;\n")[0]!.id}:   \n`);
    const emptyMutant = collectMutants(emptyFile, readFileSync(emptyFile, "utf8"))[0]!;
    let rejected = false;
    try {
      await classifyMutants([emptyMutant], { runTests: alwaysPass, coveredLines: new Map([[resolve(emptyFile), new Set([1])]]) }, 1000);
    } catch {
      rejected = true;
    }
    check("an ignore with an empty proof is rejected", rejected);
  }

  const scopeFile = join(scratch, "scope-source.ts");
  writeFileSync(scopeFile, text);
  const scope = scopeOf([scopeFile]);
  const report = buildReport("unit", scope, [...survives, ...noCoverage, ...compileError], 1000);
  const reportPath = join(scratch, "report.json");
  writeReport(reportPath, report);
  check("the report is written atomically and parses", JSON.parse(readFileSync(reportPath, "utf8")).scope.digest === scope.digest);
  check("no temp report is left behind", !existsSync(`${reportPath}.tmp-${process.pid}`));
  check("check-report accepts the current report", checkReport(reportPath).ok);
  check("a missing report fails check-report", !checkReport(join(scratch, "absent.json")).ok);

  const stale = { ...report, scope: { ...report.scope, digest: "0000" } };
  const stalePath = join(scratch, "stale.json");
  writeFileSync(stalePath, JSON.stringify(stale));
  check("a stale report fails check-report (digest drift)", !checkReport(stalePath).ok);

  writeFileSync(scopeFile, `${text}\nexport const drift = true;\n`);
  check("a changed source fails check-report (scope drift)", !checkReport(reportPath).ok);
  rmSync(scopeFile);
  check("a removed source fails check-report (scope drift)", !checkReport(reportPath).ok);

  const emptyProofPath = join(scratch, "unproven.json");
  writeFileSync(emptyProofPath, JSON.stringify({ ...report, scope: scopeOf([fixture]), survivors: [{ id: mutants[0]!.id, proof: "  " }] }));
  check("an unproven survivor fails check-report", !checkReport(emptyProofPath).ok);

  // Amendment A14: jobs > 1 and the resume journal.
  const parallelScratch = join(scratch, "parallel");
  mkdirSync(parallelScratch, { recursive: true });
  const parallelFile = join(parallelScratch, "parallel-source.ts");
  writeFileSync(parallelFile, "export const a = 1 < 2;\nexport const b = 2 > 1;\nexport const c = true;\nexport const d = false;\n");
  const parallelMutants = collectMutants(parallelFile, readFileSync(parallelFile, "utf8"));
  let active = 0;
  let peak = 0;
  const seen: string[] = [];
  const slowPass = async (mutant: Mutant): Promise<TestResult> => {
    active += 1;
    peak = Math.max(peak, active);
    seen.push(mutant.id);
    await Bun.sleep(20);
    active -= 1;
    return "pass";
  };
  const coveredAll = new Map([[resolve(parallelFile), new Set(parallelMutants.map((mutant) => mutant.line))]]);
  const journalPath = join(parallelScratch, "results.json");
  const parallel = await classifyWithResume(parallelMutants, { runTests: slowPass, coveredLines: coveredAll }, 1000, 2, journalPath);
  check("jobs=2 runs every mutant and keeps the input order", parallel.classified.length === parallelMutants.length && parallel.classified.every((entry, index) => entry.mutant.id === parallelMutants[index]!.id));
  check("jobs=2 really overlaps two test runs", peak >= 2 && parallel.recorded === 0);
  check("every verdict is in the resume journal", Object.keys(readJournal(journalPath)).length === parallelMutants.length);

  const resumed = await classifyWithResume(parallelMutants, { runTests: async () => { throw new Error("resume ran a recorded mutant"); }, coveredLines: coveredAll }, 1000, 2, journalPath);
  check("a re-run skips every recorded mutant and merges its verdicts", resumed.recorded === parallelMutants.length && resumed.classified.every((entry) => entry.outcome === "survived"));

  const partialPath = join(parallelScratch, "partial.json");
  const first = parallelMutants[0]!;
  writeJournal(partialPath, { [first.id]: { outcome: "killed" } });
  const partial = await classifyWithResume(parallelMutants, { runTests: slowPass, coveredLines: coveredAll }, 1000, 2, partialPath);
  check("a partly recorded journal keeps its verdict and runs only the rest", partial.recorded === 1 && partial.classified[0]?.outcome === "killed" && partial.classified.slice(1).every((entry) => entry.outcome === "survived"));
  check("a resumed run adds the new verdicts to the journal", Object.keys(readJournal(partialPath)).length === parallelMutants.length);

  const corruptPath = join(parallelScratch, "corrupt.json");
  writeFileSync(corruptPath, "{oops");
  let rejectedJournal = false;
  try {
    readJournal(corruptPath);
  } catch {
    rejectedJournal = true;
  }
  check("an unreadable resume journal is an error naming the file", rejectedJournal);

  // Amendment A15: a child spawned through the e2e harness with the remap exported loads the mutated source. The
  // harness reads the variable from this process's own environment, so it is set, restored, then set for the probes.
  const { spawnProxy } = await import("@accounts-proxy/test-support/e2e/proxy-process.ts");
  const probeCache = join(scratch, "probe-cache");
  const probePreload = writePreload(probeCache);
  const probeTarget = resolve(fixture);
  const probeSource = join(probeCache, "probe-mutant.ts");
  writeFileSync(probeSource, mutants[0]!.source);
  const probeEntry = join(scratch, "detonation-probe.ts");
  writeFileSync(probeEntry, `import { classify } from ${JSON.stringify(probeTarget)};\nconsole.log(classify(true, 5));\n`);
  const probeHome = { dir: scratch, port: 0, browserLog: join(scratch, "probe-browser.log"), bin: scratch };
  const probe = async (): Promise<string> => {
    const child = spawnProxy(probeHome, [], {}, probeEntry);
    child.stdin.end();
    let stdout = "";
    const reading = (async () => {
      for await (const chunk of child.stdout) stdout += new TextDecoder().decode(chunk);
    })();
    await Promise.all([child.exited, reading, new Response(child.stderr).text()]);
    return stdout.trim();
  };
  const unmutated = await probe();
  const previous = {
    preload: process.env[MUTATION_PRELOAD_ENV],
    target: process.env.ACCOUNTS_PROXY_MUTATION_TARGET,
    source: process.env.ACCOUNTS_PROXY_MUTATION_SOURCE,
  };
  process.env[MUTATION_PRELOAD_ENV] = probePreload;
  process.env.ACCOUNTS_PROXY_MUTATION_TARGET = probeTarget;
  process.env.ACCOUNTS_PROXY_MUTATION_SOURCE = probeSource;
  let detonated = "";
  try {
    detonated = await probe();
  } finally {
    for (const [name, value] of [[MUTATION_PRELOAD_ENV, previous.preload], ["ACCOUNTS_PROXY_MUTATION_TARGET", previous.target], ["ACCOUNTS_PROXY_MUTATION_SOURCE", previous.source]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
  check("a harness child spawned with the remap loads the mutated source (original answers yes)", unmutated === "yes");
  check("a harness child spawned with the remap loads the mutated source (mutant answers no)", detonated === "no");

  const failed = checks.filter(([, ok]) => !ok);
  console.log(`SELF-TEST ${failed.length === 0 ? "PASS" : "FAIL"} (${checks.length - failed.length}/${checks.length} checks)`);
  rmSync(scratch, { recursive: true, force: true });
  return failed.length === 0 ? 0 : 3;
}

if (import.meta.main) process.exit(await main());
