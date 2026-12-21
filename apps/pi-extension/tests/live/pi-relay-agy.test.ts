// Live tier for pi-inference (uc-pi-5) on relay-agy through the real pi 1.5.2 binary. Runs only with
// ACCOUNTS_PROXY_LIVE=1; without it every test skips. Never part of `verify`.
//
// Model selection: live GET /pi/models.json on 2026-12-20 listed 18 ap-relay-agy models, including
// relay-agy/gemini-3.5-flash-lite with api google-generative-ai, baseUrl /gemini/v1beta, reasoning false, no
// thinkingLevelMap and no compat. A3 thinking is exempt by design because rule P5 keeps the catalog's
// thinkingBudget verbatim. The anthropic-messages relay-agy route was measured to refuse pi's
// cache_control/eager_input_streaming extras; the google-generative-ai route passes them. Output cap 32 via
// per-provider modelOverrides.
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTemporary, removeTemporary } from "@accounts-proxy/test-support/temporary.ts";

const live = process.env.ACCOUNTS_PROXY_LIVE === "1";
const PI = "/opt/homebrew/bin/pi";
const EXTENSION = join(import.meta.dir, "..", "..", "src", "main", "extension.ts");
const DAEMON = process.env.ACCOUNTS_PROXY_URL ?? "http://127.0.0.1:4141";
const TEST_TIMEOUT_MS = 120_000;
const PI_KILL_MS = 115_000;
const MAX_TOKENS = 32;
/** Tool turns carry the call and the answer; measured antigravity rule uses 128 for the same model. */
const TOOL_TOKENS = 128;

const MINIMAL_FLAGS = [
  "--system-prompt",
  "Answer in one word.",
  "--tools",
  "read",
  "--no-context-files",
  "--no-skills",
  "--no-prompt-templates",
  "--no-mcp",
  "--no-extensions",
  "--no-session",
] as const;

const MODEL_ID = "relay-agy/gemini-3.5-flash-lite";
const MODEL = `ap-relay-agy/${MODEL_ID}`;

const agentDirs: string[] = [];
afterEach(() => {
  while (agentDirs.length > 0) removeTemporary(agentDirs.pop());
});

function freshAgentDir(): string {
  const dir = makeTemporary("pi-live");
  agentDirs.push(dir);
  return dir;
}

function spawnEnv(extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  return { ...env, ...extra };
}

async function runPi(args: readonly string[], extraEnv: Record<string, string> = {}): Promise<{ code: number; out: string }> {
  const child = Bun.spawn([PI, ...args], { env: spawnEnv(extraEnv), stdout: "pipe", stderr: "pipe" });
  const timer = setTimeout(() => child.kill(), PI_KILL_MS);
  try {
    const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    return { code, out: `${stdout}\n${stderr}` };
  } finally {
    clearTimeout(timer);
  }
}

function writeCap(dir: string, cap: number = MAX_TOKENS): void {
  writeFileSync(join(dir, "models.json"), JSON.stringify({ providers: { "ap-relay-agy": { modelOverrides: { [MODEL_ID]: { maxTokens: cap } } } } }));
}

type Manifest = { auth: { command: string[]; env: string }; config: { url: string } };
type StaticDoc = { providers: Record<string, Record<string, unknown>> };

async function daemonToken(manifestDoc: Manifest): Promise<string> {
  const child = Bun.spawn(manifestDoc.auth.command, { env: spawnEnv({}), stdout: "pipe", stderr: "pipe" });
  const timer = setTimeout(() => child.kill(), PI_KILL_MS);
  try {
    const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    expect(code).toBe(0);
    return stdout.trim();
  } finally {
    clearTimeout(timer);
  }
}

async function staticDocument(): Promise<{ doc: StaticDoc; token: string }> {
  const manifestDoc = (await (await fetch(`${DAEMON}/.well-known/pi`)).json()) as Manifest;
  const token = await daemonToken(manifestDoc);
  const response = await fetch(manifestDoc.config.url, { headers: { authorization: `Bearer ${token}` } });
  expect(response.status).toBe(200);
  return { doc: (await response.json()) as StaticDoc, token };
}

describe("pi inference on relay-agy (live)", () => {
  test.skipIf(!live)(
    "relay-agy x google-generative-ai: a tool turn reads the file and answers PINEAPPLE [feature=pi-inference use-case=uc-pi-5 tier=live dependency=relay-agy polarity=positive]",
    async () => {
      const dir = freshAgentDir();
      writeCap(dir, TOOL_TOKENS);
      const neutralDir = realpathSync(mkdtempSync(join(tmpdir(), "pi-read-")));
      agentDirs.push(neutralDir);
      const file = join(neutralDir, "pineapple.txt");
      writeFileSync(file, "PINEAPPLE\n");
      const result = await runPi(
        ["-e", EXTENSION, ...MINIMAL_FLAGS, "-p", "--model", MODEL, `Use the read tool on ${file} and reply with its single word`],
        { PI_CODING_AGENT_DIR: dir },
      );
      expect(result.code).toBe(0);
      expect(result.out.toUpperCase()).toContain("PINEAPPLE");
    },
    TEST_TIMEOUT_MS,
  );

  test.skipIf(!live)(
    "relay-agy x google-generative-ai: a wrong token is a 401 before any upstream call [feature=pi-inference use-case=uc-pi-5 tier=live dependency=relay-agy polarity=negative]",
    async () => {
      const dir = freshAgentDir();
      const { doc } = await staticDocument();
      (doc.providers["ap-relay-agy"] as Record<string, unknown>)["modelOverrides"] = { [MODEL_ID]: { maxTokens: MAX_TOKENS } };
      writeFileSync(join(dir, "models.json"), JSON.stringify(doc));
      const result = await runPi(["-p", ...MINIMAL_FLAGS, "--model", MODEL, "Reply with exactly: OK"], {
        PI_CODING_AGENT_DIR: dir,
        ACCOUNTS_PROXY_TOKEN: "wrong",
      });
      expect(result.code).not.toBe(0);
      expect(result.out).toMatch(/401|unauthorized/i);
    },
    TEST_TIMEOUT_MS,
  );
});
