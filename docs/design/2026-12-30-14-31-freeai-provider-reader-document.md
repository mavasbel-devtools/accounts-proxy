# Reader document design: FreeAI setup and use

![2026-12-30-14-31-freeai-provider-reader-document](2026-12-30-14-31-freeai-provider-reader-document.drawio.svg)

## Project README design

Primary reader: an operator who already runs accounts-proxy and wants FreeAI in opencode or pi. Purpose: show the provider, supported native format, setup, verification, limits and recovery without guessing. Supported environment evidence: repository scripts (`bun run proxy`, `bun run test`, `bun run test:e2e`, `bun run lint:docs`) and Bun 1.4.2 pin; no version claim beyond inspected repository. Output destination: existing `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/README.md` updated in place; supporting references under `/Users/mavasbel/Dev/repos/devtools/accounts-proxy/docs/reference/` updated in place. Exclusions: other providers' setup, deployment, account rotation, FreeAI pricing beyond captured facts.

![2026-12-30-14-31-freeai-provider-reader-document](2026-12-30-14-31-freeai-provider-reader-document.drawio.svg)

## First successful result

Prerequisites: accounts-proxy installed and configured; a FreeAI API token created at `https://www.freeai.com/settings/api`; operator owns the account. Steps: add `freeai` to config with `enabled: true` (the provider is opt-in; no subscription terms acknowledgement is required because it is an API-key gateway, matching existing gateways—verify exact schema in implementation); run `bun run proxy login freeai` (or installed `accounts-proxy login freeai`) and enter the key at the hidden prompt; restart or let the daemon load config; read models through the proxy, check opencode `GET /opencode/config.json` or pi `GET /pi/models.json`; send one native OpenAI Chat Completions request. Observable first success: config lists `ap-freeai` and its models; a `POST /freeai/v1/chat/completions` request returns a JSON answer or SSE stream; no key appears in output. Expected time/resources only after measurement; no invented timing.

![2026-12-30-14-31-freeai-provider-reader-document-flowchart-first-run](2026-12-30-14-31-freeai-provider-reader-document-flowchart-first-run.drawio.svg)

## Reader navigation

Existing README sections to update in place: provider table/matrix, provider setup (FreeAI key login and config example), base path and native format, model behavior, troubleshooting (401 invalid key, 429 Retry-After, 400 unsupported feature, model_not_free, `x-request-id`), test commands, links to architecture and decisions. Reference docs to update in place: `docs/reference/2026-10-17-19-26-providers.md`, `proxy-api.md`, `proxy-openapi.json`, `format-fields.md`, `models.md`, `client-setup.md`, plus new FreeAI capture. Keep one canonical command per tier; link authoritative design instead of copying procedures.

## Maintenance map

| Claim/command | Authoritative source | Validation environment | Owner | Review trigger |
|---|---|---|---|---|
| Provider count/name/matrix | `README.md`, `docs/architecture.drawio`, `docs/architecture.md`, `docs/decisions.md`, core model list | repository verify pass | maintainer | provider add/remove or matrix change |
| FreeAI endpoints/auth/models | `docs/reference/2026-12-30-14-31-freeai-api.md` and raw captures | capture checksum + docs lint | maintainer | vendor docs change |
| Commands `bun run proxy`, `bun run test`, `bun run test:e2e`, `bun run lint:docs` | `package.json` scripts and `scripts/gate/*` | Bun 1.4.2 on contributor host | maintainer | script rename or gate change |
| Key safety/login commands | CLI contract design and existing CLI help | CLI/component/e2e tests | maintainer | login flow change |

## Fresh-reader gates

Unbound until implementation. Bind exact commands: `bun run lint:docs`, FreeAI focused unit/component/e2e tests, `bun run verify`, and a documented-command smoke run from an isolated temp home; expected exit 0, zero broken links, all documented commands available, one command per test tier. The docs-in-step test (`apps/proxy/tests/unit/docs-in-step.test.ts`) checks reference docs against code routes, headers, commands and provider list. Negative coverage: missing key, invalid key, unsupported format, 429 Retry-After, 500 list fallback; documented recovery must match tested behavior. No real key in examples.

## Negative requirements

Do not document unsupported formats as available, do not suggest putting the key on the command line or in env, do not claim live proof without key, do not invent model ids beyond capture/builtin, and do not duplicate the procedure across docs. Document missing config, unavailable dependency, denied access, timeout and failed login recovery.

## Diagrams

| File | Kind | Title | Parent | Embed |
|---|---|---|---|---|
| 2026-12-30-14-31-freeai-provider-reader-document.drawio | context | Context: FreeAI reader entry points | none | top |
| 2026-12-30-14-31-freeai-provider-reader-document-flowchart-first-run.drawio | flowchart | Flowchart: FreeAI first-run setup and recovery | none | section |
