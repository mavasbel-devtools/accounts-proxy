// relay-agy provider (ProviderPort): the ported agy seams serve all four caller formats. The caller's turn is
// translated to the Gemini-native request (step 4), the ported envelope is built (step 3), the shared Google account
// carries it through cloudcode-pa (step 6 upstream), and the measured answer is translated back to the caller's
// format. Gemini callers get the measured response shape unchanged.
//
// Error algebra (interface record): an untranslatable caller field is 400 `unsupported_feature` (or dropped under
// `x-proxy-lossy` and reported), an unknown model is 400 `unknown_model`, a malformed body is 400 `invalid_request`,
// an unusable sign-in (missing account, rejected renewal) is 503 `provider_disabled` naming the sign-in fix, and
// upstream failures (429 with `retry-after` included) pass through as the shared errors render them.
import { asProxyError, InvalidRequestError, ProviderAuthRequiredError, ProviderDisabledError, UnknownModelError, UnsupportedFeatureError, UpstreamError } from "@accounts-proxy/core/domain/errors.ts";
import type { ModelCatalog, WireFormat } from "@accounts-proxy/core/domain/models.ts";
import { errorMessage } from "@accounts-proxy/core/domain/services/error-message.ts";
import { googleErrorEnvelope } from "@accounts-proxy/core/domain/services/google-error.ts";
import { parseJsonBody } from "@accounts-proxy/core/domain/services/json-body.ts";
import { bodyOf, DROPPED_HEADER, type HttpResponse, type RawRequest } from "@accounts-proxy/core/domain/wire.ts";
import type { ClockPort, LoggerPort } from "@accounts-proxy/core/ports/outbound/system.ts";
import { ProviderPort } from "@accounts-proxy/core/ports/outbound/provider.ts";
import { applyForwardAliases, applyReverseAliases } from "@accounts-proxy/provider-relay-agy/domain/relay-alias.ts";
import { buildEnvelope, type RelayContent, type RelaySystemInstruction, type RelayTool, type RelayToolConfig } from "@accounts-proxy/provider-relay-agy/domain/relay-envelope.ts";
import { toModelInfo, type RelayModelDescriptor } from "@accounts-proxy/provider-relay-agy/domain/relay-models.ts";
import { capturedSignatures, signReplayedCalls } from "@accounts-proxy/provider-relay-agy/domain/relay-signature.ts";
import { translateAnswer, translateTurn } from "@accounts-proxy/provider-relay-agy/domain/relay-translate.ts";
import type { RelayAgyCatalogPort, RelayAgyListing, RelayAgyUpstreamPort, RelaySignatureStorePort } from "@accounts-proxy/provider-relay-agy/ports/outbound/relay-agy.ts";

/** Every caller format is served natively: the translations happen at the seam, not by refusing the caller. */
export const RELAY_AGY_FORMATS: readonly WireFormat[] = ["anthropic-messages", "openai-chat", "openai-responses", "gemini"];

/** The route each non-Gemini format lives on (the model travels in the body). */
const FORMAT_ROUTES: Readonly<Record<Exclude<WireFormat, "gemini">, string>> = {
  "anthropic-messages": "/v1/messages",
  "openai-chat": "/v1/chat/completions",
  "openai-responses": "/v1/responses",
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * The native method of a `/v1beta/models/<model>:<method>` path: the last colon precedes it. The route handler
 * forwards only a path its own identical pattern parsed (`geminiModelRoute`), so no shape check happens here.
 */
const geminiMethod = (path: string): string => path.slice(path.lastIndexOf(":") + 1);

const candidatesOf = (response: Record<string, unknown>): Record<string, unknown> | undefined => {
  const candidates = response["candidates"];
  if (!Array.isArray(candidates)) return undefined;
  return isObject(candidates[0]) ? candidates[0] : undefined;
};

/**
 * The streamed responses merged into one public `GenerateContentResponse` (decision Q4): every candidate's parts
 * concatenated, the last stated finish reason and usage metadata kept, and every other top-level field of the first
 * response carried. Empty input never reaches this function.
 */
function mergeResponses(responses: readonly Record<string, unknown>[]): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...responses[0]! };
  const parts: unknown[] = [];
  let candidate: Record<string, unknown> | undefined;
  let finishReason: unknown;
  let usage: Record<string, unknown> | undefined;
  for (const response of responses) {
    const current = candidatesOf(response);
    candidate ??= current;
    const content = current !== undefined && isObject(current["content"]) ? current["content"] : undefined;
    if (content !== undefined && Array.isArray(content["parts"])) parts.push(...content["parts"]);
    if (current !== undefined && typeof current["finishReason"] === "string") finishReason = current["finishReason"];
    if (isObject(response["usageMetadata"])) usage = response["usageMetadata"];
  }
  if (candidate !== undefined) {
    const content = isObject(candidate["content"]) ? candidate["content"] : {};
    merged["candidates"] = [{ ...candidate, content: { ...content, parts }, ...(finishReason !== undefined ? { finishReason } : {}) }];
  }
  if (usage !== undefined) merged["usageMetadata"] = usage;
  return merged;
}

export class RelayAgyProvider extends ProviderPort {
  readonly id = "relay-agy";
  readonly formats = RELAY_AGY_FORMATS;

  constructor(
    private readonly catalog: RelayAgyCatalogPort,
    private readonly upstream: RelayAgyUpstreamPort,
    private readonly signatures: RelaySignatureStorePort,
    private readonly clock: ClockPort,
    private readonly logger: LoggerPort,
  ) {
    super();
  }

  async nativeFormats(_model: string): Promise<ReadonlySet<WireFormat>> {
    return new Set(this.formats);
  }

  models(): Promise<ModelCatalog> {
    return this.catalogOf(this.catalog.listing());
  }

  override refreshModels(): Promise<ModelCatalog> {
    return this.catalogOf(this.catalog.refresh());
  }

  private async catalogOf(pending: Promise<RelayAgyListing>): Promise<ModelCatalog> {
    const { source, descriptors } = await pending;
    return { provider: this.id, formats: this.formats, source, models: descriptors.map((d) => toModelInfo(d, this.id)) };
  }

  async passthrough(model: string, request: RawRequest): Promise<HttpResponse> {
    const method = this.methodOf(request);
    const body = parseJsonBody(request.body);
    const draft = translateTurn(request.format, body, { lossy: request.lossy });
    const descriptor = await this.descriptor(model);
    const dropped = [...draft.dropped];
    const contents = signReplayedCalls(draft.contents, model, await this.signatures.signatures(), dropped);
    const headers: Record<string, string> = {};
    if (dropped.length > 0) headers[DROPPED_HEADER] = [...new Set(dropped)].join(",");

    const aliased = applyForwardAliases(
      {
        contents,
        ...(draft.systemInstruction !== undefined ? { systemInstruction: draft.systemInstruction } : {}),
        ...(draft.tools !== undefined ? { tools: draft.tools } : {}),
        ...(draft.toolConfig !== undefined ? { toolConfig: draft.toolConfig } : {}),
      },
      (entry) => this.logger.warn(`${this.id}: namespace alias collision, entry kept: ${entry}`),
    ) as {
      readonly contents: readonly RelayContent[];
      readonly systemInstruction?: RelaySystemInstruction;
      readonly tools?: readonly RelayTool[];
      readonly toolConfig?: RelayToolConfig;
    };
    const responses = this.upstream.stream({
      modelWireId: model,
      modelEnum: descriptor.enumPlaceholder,
      turns: draft.turns,
      build: (snapshot) =>
        buildEnvelope({
          ...aliased,
          generationConfig: draft.generationConfig,
          ...(descriptor.thinkingBudget !== undefined ? { thinkingBudget: descriptor.thinkingBudget } : {}),
          labels: snapshot.labels,
          sessionId: snapshot.sessionId,
        }),
      signal: request.signal,
    });

    if (request.format === "gemini" && method === "streamGenerateContent") return this.streamResponses(model, responses, request, headers);
    const all: Record<string, unknown>[] = [];
    for await (const response of responses) {
      await this.capture(response);
      all.push(applyReverseAliases(response) as Record<string, unknown>);
    }
    if (all.length === 0) throw new UpstreamError(this.id, 502, "empty stream: the upstream ended without any response");
    const merged = mergeResponses(all);
    if (request.format === "gemini") {
      this.logger.info(`${this.id}: generateContent model=${model} -> ${all.length} upstream responses merged`);
      return { status: 200, headers: { "content-type": "application/json", ...headers }, body: bodyOf(JSON.stringify(merged)) };
    }
    const answer = translateAnswer(request.format, {
      model,
      id: typeof merged["responseId"] === "string" ? merged["responseId"] : `${this.id}-${this.clock.now()}`,
      createdAt: Math.floor(this.clock.now() / 1000),
      response: merged,
    });
    this.logger.info(`${this.id}: ${request.format} model=${model} -> answer from ${all.length} upstream responses`);
    return { status: 200, headers: { "content-type": "application/json", ...headers }, body: bodyOf(JSON.stringify(answer)) };
  }

  /** The route and method checks, before any upstream call. */
  private methodOf(request: RawRequest): string {
    if (request.format !== "gemini") {
      if (request.path.endsWith("/count_tokens")) throw new UnsupportedFeatureError(["count_tokens"], `${this.id} (the ported upstream has no token-count endpoint)`);
      if (request.path !== FORMAT_ROUTES[request.format]) throw new InvalidRequestError(`${this.id} has no route ${request.path} for ${request.format}`);
      return "generateContent";
    }
    const method = geminiMethod(request.path);
    if (method === "countTokens") throw new UnsupportedFeatureError(["countTokens"], `${this.id} (the ported upstream has no token-count endpoint)`);
    if (method !== "generateContent" && method !== "streamGenerateContent") throw new UnsupportedFeatureError([method], `${this.id} serves only generateContent and streamGenerateContent`);
    return method;
  }

  /** An unusable sign-in is a fast 503 naming the fix; the catalog's auth error is the signal. */
  private async descriptor(model: string): Promise<RelayModelDescriptor> {
    let descriptor: RelayModelDescriptor | undefined;
    try {
      descriptor = await this.catalog.descriptor(model);
    } catch (error) {
      if (error instanceof ProviderAuthRequiredError) throw new ProviderDisabledError(this.id, error.detail);
      throw error;
    }
    if (descriptor === undefined) throw new UnknownModelError(`${this.id}/${model}`);
    return descriptor;
  }

  /** A signature save failure never breaks the answer: the call still travels, only the next replay is unsigned. */
  private async capture(response: Record<string, unknown>): Promise<void> {
    for (const { id, signature } of capturedSignatures(response)) {
      try {
        await this.signatures.saveSignature(id, signature);
      } catch (error) {
        this.logger.warn(`${this.id}: signature persist failed: ${errorMessage(error)}`);
      }
    }
  }

  /** Gemini `:streamGenerateContent`: SSE with `alt=sse`, else a JSON array written incrementally (measured shapes). */
  private async streamResponses(
    model: string,
    responses: AsyncIterable<Record<string, unknown>>,
    request: RawRequest,
    headers: Readonly<Record<string, string>>,
  ): Promise<HttpResponse> {
    const sse = request.query["alt"] === "sse";
    const iterator = responses[Symbol.asyncIterator]();
    const first = await iterator.next();
    if (first.done === true) throw new UpstreamError(this.id, 502, "empty stream: the upstream ended without any response");
    this.logger.info(`${this.id}: streamGenerateContent model=${model} (${sse ? "sse" : "json"}) first response received`);
    return { status: 200, headers: { "content-type": sse ? "text/event-stream" : "application/json", ...headers }, body: this.frames(first.value, iterator, sse, model) };
  }

  private async *frames(first: Record<string, unknown>, rest: AsyncIterator<Record<string, unknown>>, sse: boolean, model: string): AsyncIterable<Uint8Array> {
    const encoder = new TextEncoder();
    let count = 0;
    const frame = (value: unknown) => (sse ? `data: ${JSON.stringify(value)}\r\n\r\n` : `${count++ > 0 ? ",\r\n" : "["}${JSON.stringify(value)}`);
    try {
      await this.capture(first);
      yield encoder.encode(frame(applyReverseAliases(first)));
      for (;;) {
        const next = await rest.next();
        if (next.done === true) break;
        await this.capture(next.value);
        yield encoder.encode(frame(applyReverseAliases(next.value)));
      }
    } catch (error) {
      this.logger.warn(`${this.id}: stream failed after the first byte (model=${model}): ${errorMessage(error)}`);
      yield encoder.encode(frame(googleErrorEnvelope(asProxyError(error))));
    } finally {
      await rest.return?.();
    }
    if (!sse) yield encoder.encode("]");
  }
}
