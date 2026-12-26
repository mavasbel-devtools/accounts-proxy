![2026-12-23-11-29-antigravity-2-42-recording-product-tree](2026-12-23-11-29-antigravity-2-42-recording-product-tree.drawio.svg)

# Product tree: Antigravity 2.42 recording

## Purpose
Deliver an isolated macOS recording path for the installed Antigravity client and use the verified 2.42.0 capture to synchronize the shared `antigravity` / `relay-agy` provider profile without changing host credentials or existing Linux behavior.

## Capability tree
| Product capability | Product use case | Architecture nodes | Primary scenarios | Release evidence |
|---|---|---|---|---|
| Isolated macOS recording | Run the installed Antigravity 2.42.0 in a self-contained macOS profile with network capture | `scripts/recon/cli.ts`, `scripts/recon/clients.ts`, `scripts/recon/sandbox/*`, `scripts/recon/workflows/*` | `RECORD-1`, `RECORD-2`, `RECORD-N1`, `RECORD-N2` | `bun scripts/recon/cli.ts isolation`, unit/component suites, live probe output |
| Verified capture retention | Turn the isolated run into a sanitized measurement with checksum and explicit unknowns | `scripts/recon/mitm/*`, `docs/reference/*` | `RECORD-3`, `RECORD-N3`, `RECORD-N4` | `measurement.json`, sidecar `OK`, redaction scan `0` |
| Provider profile synchronization | Apply only measured 2.42.0 facts to the pinned provider profile | `packages/provider-antigravity`, `packages/provider-relay-agy`, `apps/proxy` | `SYNC-1`, `SYNC-N1`, `SYNC-N2` | provider unit/component/e2e suites, mutation 100%, `bun run verify` |

The tree has no new product capability outside recording, capture integrity, and provider synchronization. Host application installation and publication are out of scope.

## Use-case dependencies
1. `RECORD-1` (isolation) precedes `RECORD-2` (live isolated record); `RECORD-2` precedes `RECORD-3` (sanitized capture).
2. `RECORD-3` and the measured delta report precede `SYNC-1`; no provider value is changed before a verified capture exists.

## Required diagrams
![2026-12-23-11-29-antigravity-2-42-recording-product-tree-sequence-record-macos](2026-12-23-11-29-antigravity-2-42-recording-product-tree-sequence-record-macos.drawio.svg)

![2026-12-23-11-29-antigravity-2-42-recording-product-tree-sequence-apply-profile](2026-12-23-11-29-antigravity-2-42-recording-product-tree-sequence-apply-profile.drawio.svg)

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-product-tree.drawio | product tree | Product tree: antigravity-2-42-recording | none | top |
| 2026-12-23-11-29-antigravity-2-42-recording-product-tree-sequence-record-macos.drawio | sequence | Sequence: record Antigravity 2.42.0 on macOS | product tree | section Required diagrams |
| 2026-12-23-11-29-antigravity-2-42-recording-product-tree-sequence-apply-profile.drawio | sequence | Sequence: apply measured profile to provider | product tree | section Required diagrams |
