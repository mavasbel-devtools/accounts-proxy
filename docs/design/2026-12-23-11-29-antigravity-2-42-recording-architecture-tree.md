![2026-12-23-11-29-antigravity-2-42-recording-architecture-tree](2026-12-23-11-29-antigravity-2-42-recording-architecture-tree.drawio.svg)

# Architecture tree: recording boundary

## Purpose
Place the macOS recording path beside the existing Linux bubblewrap path behind the existing recon seam. The architecture keeps the provider packages as the only consumers of pinned wire profiles.

## Nodes and responsibilities
| Node | Responsibility | Changed by this work |
|---|---|---|
| `scripts/recon/cli.ts` | Command entry point for isolation, clients, workflows, runs and parity | No command contract change; platform selection wired |
| `scripts/recon/clients.ts` | Client descriptors, executable discovery and profile identity | macOS client discovery added |
| `scripts/recon/sandbox/` | Isolation adapters (`bwrap` on Linux; `sandbox-exec` on macOS) | New macOS adapter and shared sandbox boundary |
| `scripts/recon/workflows/` | Per-client request production workflows | macOS launch/stop/liveness wiring |
| `scripts/recon/mitm/` | Proxy, capture and redaction pipeline | Reused unchanged; macOS receives its generated CA and proxy environment |
| `packages/provider-antigravity` | Pinned Antigravity/relay-agy wire profile, constants, adapters | Updated only from the verified 2.42.0 capture |
| `packages/provider-relay-agy` | Shared relay translation and catalog behavior | Consumes the same pinned profile; no independent profile |
| `apps/proxy` | Composition root and daemon entry points | Uses provider constants at the existing seam |

## Boundaries and invariants
- Linux `bwrap` behavior remains the existing path; platform selection is explicit and fails closed on an unsupported platform.
- The macOS sandbox profile denies host home and host Antigravity credential paths; only the profile home, the installed app bundle and required system paths are readable.
- The guardian probe runs inside the sandbox before the client starts; a failed probe aborts before any client login.
- Capture writes happen only after redaction; the capture artifact and its sidecar are the only output consumed by provider work.

## Required diagram
![2026-12-23-11-29-antigravity-2-42-recording-architecture-tree](2026-12-23-11-29-antigravity-2-42-recording-architecture-tree.drawio.svg)

## Diagrams
| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-23-11-29-antigravity-2-42-recording-architecture-tree.drawio | architecture | Architecture: accounts-proxy recording boundary | none | top |
