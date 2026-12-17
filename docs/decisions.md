# Decisions

One line per decision that still binds the code, with the date and the commit that introduced it. Every decision is
enforced by the file or law named in its line; the laws as a whole are in [AGENTS.md](../AGENTS.md).

| Date | Decision | Commit |
|---|---|---|
| 2026-10-06 | One local daemon binds `127.0.0.1` only, on port 4141 by default, and serves the Anthropic Messages, OpenAI Chat, OpenAI Responses and Gemini formats (`apps/proxy/src/composition/container.ts`, `packages/core/src/domain/config.ts`). | `418c2fc2f7b5b0ac8dee143e8e2e11b65cbc9e14` |
| 2026-10-06 | A model is served only in the formats its provider accepts natively; any other format answers `400 unsupported_feature`, because the proxy does not translate between formats (P5 cancelled; `apps/proxy/src/application/passthrough-service.ts`). The relay law of 2026-12-16 supersedes this for future work. | `b6f812f8f9e6a93d5c5025bf0e6b67afe663d764` |
| 2026-10-07 | A sign-in opens the browser and captures the loopback redirect; a pasted code (`--manual`) is only the headless fallback (`apps/proxy/src/application/login-service.ts`). | `3734f3feddb78bf30d188005f5df4828040a084a` |
| 2026-10-11 | Every route except `/health`, `/.well-known/opencode` and `/.well-known/pi` requires the proxy token from `<data>/token.json`, compared in constant time (`apps/proxy/src/adapters/inbound/http/route-handler.ts`). | `3984c37e0dbde35168d0708d7385d256a19cdad9` |
| 2026-10-12 | API-key gateways are allowed, reversing the earlier decision to support subscription accounts only (`packages/provider-gateway`, `packages/provider-openrouter`, `packages/provider-opencode`, `packages/provider-cheaper-inference`). | `d83e0c0f6f3f5d6fc3903aef580572222c0bd07b` |
| 2026-10-16 | The project is named `accounts-proxy`, its model prefix is `ap` and its environment is `ACCOUNTS_PROXY_*` ([rename record](reference/2026-10-16-14-40-project-rename.md)). | `725fb8927016979de8e2847f147f9e51a6b4e9d2` |
| 2026-10-21 | The plugin repositories and the plugins installed in OpenCode are never modified; the proxy and the plugins stay independent (P8 cancelled, [AGENTS.md](../AGENTS.md) §4). | `facc96f206e68042266e66e5c258faf76a57abe5` |
| 2026-10-21 | Every reference client runs only inside the bubblewrap profile sandbox, with its own home, XDG tree, machine identity and per-run CA (`scripts/recon/`). | `48e96f444e034295a34d4ef8ed60c1c192013313` |
| 2026-10-21 | The proxy makes only the calls its clients make and never generates their telemetry or feature-flag traffic (`scripts/recon/`, [AGENTS.md](../AGENTS.md) §7). | `5e7635f97c02492c1d0f331ef35c2c7024baf18f` |
| 2026-10-27 | Every provider's credentials live in one accounts file, read on every request so a hand edit applies to the next request (`apps/proxy/src/adapters/outbound/file-stores.ts`). | `b5fddea6ff2008be607136bdffc7b522b9c476ad` |
| 2026-10-28 | Every persistent write takes the cross-process lock in `<dir of the file>/locks/` and is atomic (temporary file, re-read, rename) (`apps/proxy/src/adapters/outbound/file-lock.ts`, `apps/proxy/src/adapters/outbound/file-stores.ts`). | `ae063f62c5420774c5dc372fc75ce338f6550166` |
| 2026-10-28 | Every model list, the reference catalog included, is kept in memory and on disk, fetched once at startup, reused for `modelListMaxAgeMinutes`, and refreshed in the background past that age or 60 s after a failure (`apps/proxy/src/adapters/outbound/model-reference-catalog.ts`). | `1241edf983ceb0a1f64d463d38b383b435c9f9f2` |
| 2026-10-30 | All of the proxy's data lives in `<repo>/.cache/` (`ACCOUNTS_PROXY_HOME` overrides it), and the proxy never reads another client's credential files (`apps/proxy/src/composition/container.ts`). | `2a49cec1951d2160627660672f6f4902c2007728` |
| 2026-11-06 | `cost` reports what the upstream charged, taken from the usage log, instead of catalogue prices (`apps/proxy/src/application/spend-report-service.ts`). | `b4991c9255738fbe6b12e2c197472a3e30c192d0` |
| 2026-11-16 | The proxy describes itself to pi: a generated `models.json`, a well-known manifest, and a pi extension that registers every provider at pi startup (`packages/dialect-pi`, `apps/pi-extension`). | `fd921a02889767c170c6206eef42fe7b5ac7e348` |
| 2026-12-16 | Relay law: a caller's turn is relayed through the real client's own transport, and the proxy translates at the inbound and outbound seams. Declared in [AGENTS.md](../AGENTS.md) §1; no relay code exists in the tree at this commit. | `59786acd361cd22d22d774bf2ebb87ae494f98c7` |
