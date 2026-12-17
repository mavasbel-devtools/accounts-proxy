// The relay-agy namespace alias: the upstream tool namespace `tools.opencode.` travels as `tools.agy.` on the
// wire and is restored on every answer (AGENTS.md §3 wire law, deviation F11).
//
// Provenance: the token table is the repository's one shared table (`NAMESPACE_ALIASES` in
// `packages/provider-antigravity/src/domain/namespace-alias.ts`), and the deep reverse rewrite below copies that
// file's semantics; the provider deep-reverses complete JSON frames, so the antigravity stream-chunk hold is not
// needed here. The forward path is relay-owned on purpose: the shared `applyForwardAliases` has a whole-payload
// `skipped=true` guard that
// returns the payload unchanged when any `tools.agy.` token is present, so `tools.opencode.*` survives toward
// Google (measured at step 9: `row8 skipped=true opencodeRemains=true agy=true`). The ledger (contracts row 8)
// requires zero skips and both namespaces rewritten; this module therefore rewrites every occurrence and, on a
// per-entry collision (a `tools.agy.<suffix>` already present), skips only that entry and reports it.
//
// Pure: no I/O. A collision is reported through the caller's callback so the adapter owns the log line.
import { NAMESPACE_ALIASES, type NamespaceAlias } from "@accounts-proxy/provider-antigravity/domain/namespace-alias.ts";

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** A tool name after the namespace token: letters, digits, underscores, dots and hyphens. */
const SUFFIX = /^[A-Za-z0-9_.-]+/;

function replaceTokens(text: string, table: readonly NamespaceAlias[]): string {
  let out = text;
  for (const row of table) out = out.split(row.to).join(row.from);
  return out;
}

/** Deep-maps every string leaf; keys and non-string leaves pass through untouched. */
function mapStrings(value: unknown, replace: (text: string) => string): unknown {
  if (typeof value === "string") return replace(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, replace));
  if (isObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = mapStrings(entry, replace);
    return out;
  }
  return value;
}

/** Every `<token><suffix>` present in the payload, as the set of suffixes (collision input). */
function suffixesOf(value: unknown, token: string, into: Set<string> = new Set()): Set<string> {
  if (typeof value === "string") {
    let at = value.indexOf(token);
    while (at !== -1) {
      const suffix = value.slice(at + token.length).match(SUFFIX)?.[0];
      if (suffix !== undefined) into.add(suffix);
      at = value.indexOf(token, at + token.length);
    }
    return into;
  }
  if (Array.isArray(value)) {
    for (const item of value) suffixesOf(item, token, into);
    return into;
  }
  if (isObject(value)) {
    for (const entry of Object.values(value)) suffixesOf(entry, token, into);
    return into;
  }
  return into;
}

/** Rewrites every from-token; a to-token of the same suffix already present skips only that entry. */
function replaceOccurrences(
  text: string,
  row: NamespaceAlias,
  existing: ReadonlySet<string>,
  onCollision: (entry: string) => void,
): string {
  let out = "";
  let cursor = 0;
  for (;;) {
    const at = text.indexOf(row.from, cursor);
    if (at === -1) break;
    out += text.slice(cursor, at);
    const suffix = text.slice(at + row.from.length).match(SUFFIX)?.[0] ?? "";
    if (suffix !== "" && existing.has(suffix)) {
      onCollision(row.from + suffix);
      out += row.from;
    } else {
      out += row.to;
    }
    cursor = at + row.from.length;
  }
  return out + text.slice(cursor);
}

/**
 * Deep-replaces every from-token with its to-token in all string leaves. There is no whole-payload skip: an
 * existing to-token never blocks the others. A per-entry collision (to-token + the same suffix) leaves that entry
 * as the from-token and calls `onCollision` with it.
 */
export function applyForwardAliases(
  value: unknown,
  onCollision: (entry: string) => void,
  table: readonly NamespaceAlias[] = NAMESPACE_ALIASES,
): unknown {
  const existing = table.map((row) => suffixesOf(value, row.to));
  return mapStrings(value, (text) => {
    let out = text;
    table.forEach((row, index) => {
      out = replaceOccurrences(out, row, existing[index]!, onCollision);
    });
    return out;
  });
}

/** Deep-replaces every to-token with its from-token in all string leaves (antigravity reverse semantics). */
export function applyReverseAliases(value: unknown, table: readonly NamespaceAlias[] = NAMESPACE_ALIASES): unknown {
  return mapStrings(value, (text) => replaceTokens(text, table));
}
