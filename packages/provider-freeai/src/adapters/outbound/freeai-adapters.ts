// FreeAI outbound adapters (design 2026-12-30-14-31-freeai-provider-architecture-tree.md): catalog source and key login.
import { ProviderAuthRequiredError } from "@accounts-proxy/core/domain/errors.ts";
import type { ProviderId } from "@accounts-proxy/core/domain/models.ts";
import { readAll } from "@accounts-proxy/core/domain/wire.ts";
import type { HashPort } from "@accounts-proxy/core/ports/outbound/system.ts";
import type { HttpTransportPort } from "@accounts-proxy/core/ports/outbound/transport.ts";
import { GatewayKeyLogin, type KeyIdentity } from "@accounts-proxy/provider-gateway/adapters/outbound/gateway-key-login.ts";
import { CATALOG_TIMEOUT_MS, type GatewayModel } from "@accounts-proxy/provider-gateway/domain/gateway.ts";
import { GatewayCatalogSourcePort } from "@accounts-proxy/provider-gateway/ports/outbound/gateway.ts";
import { MODELS_PATH, parseModels } from "@accounts-proxy/provider-freeai/domain/freeai.ts";

async function getModels(transport: HttpTransportPort, apiBase: string, key: string): Promise<{ status: number; text: string }> {
  const response = await transport.send({
    method: "GET",
    url: `${apiBase}${MODELS_PATH}`,
    headers: { accept: "application/json", authorization: `Bearer ${key}` },
    timeoutMs: CATALOG_TIMEOUT_MS,
  });
  return { status: response.status, text: await readAll(response.body) };
}

/** Fetches `GET /models` with the stored key and parses it; without a key it throws so the list cache answers the built-in catalog as `static`. */
export class FreeAiCatalogSource extends GatewayCatalogSourcePort {
  constructor(
    private readonly transport: HttpTransportPort,
    private readonly apiBase: string,
  ) {
    super();
  }

  async fetch(key: string | undefined): Promise<readonly GatewayModel[]> {
    if (key === undefined) throw new Error("freeai: no API key");
    const { status, text } = await getModels(this.transport, this.apiBase, key);
    if (status !== 200) throw new Error(`model list HTTP ${status}`);
    return parseModels(text);
  }
}

/** `login freeai`: the hidden key prompt and the vendor key check (`GET /models`). */
export class FreeAiKeyLogin extends GatewayKeyLogin {
  readonly provider = "freeai" as unknown as ProviderId;
  readonly question = "FreeAI API key (freeai.com/settings/api): ";

  constructor(
    hash: HashPort,
    private readonly transport: HttpTransportPort,
    private readonly apiBase: string,
  ) {
    super(hash);
  }

  protected async identify(key: string): Promise<KeyIdentity> {
    const { status } = await getModels(this.transport, this.apiBase, key);
    if (status !== 200) throw new ProviderAuthRequiredError(this.provider, `the key was refused: HTTP ${status}`);
    return { id: undefined, label: undefined };
  }
}
