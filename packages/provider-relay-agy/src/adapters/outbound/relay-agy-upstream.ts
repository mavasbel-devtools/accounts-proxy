// The relay-agy upstream: one logical generation through cloudcode-pa on the shared Google account. It mirrors
// `AntigravityRunner` (open-code-antigravity-auth @ 5c6f7c2 StreamChatUseCase.ts): the trajectory snapshot is computed
// once per logical request and reused across retries, the account is refreshed proactively, a 401 rotates the token
// once (only before anything was yielded), the transient geo-gate retries use 2 s / 8 s (wire law 14), and the step
// counter advances only after a completed stream. The outer cloudcode-pa envelope is built by the shared API client;
// this adapter unwraps it and yields the public `GenerateContentResponse` objects the answer reader expects.
import { ProviderAuthRequiredError, UpstreamError } from "@accounts-proxy/core/domain/errors.ts";
import type { ClockPort, LoggerPort, RandomPort, TimerPort } from "@accounts-proxy/core/ports/outbound/system.ts";
import type { ActiveAccount, AntigravityApiPort, AntigravitySessionPort, AntigravityStatePort } from "@accounts-proxy/provider-antigravity/ports/outbound/antigravity.ts";
import { TrajectoryState } from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";
import { RelayAgyUpstreamPort, type RelayUpstreamInput } from "@accounts-proxy/provider-relay-agy/ports/outbound/relay-agy.ts";

/** Source StreamChatUseCase LOCATION_RETRY_BACKOFF_MS (transient geo-gate law 14): 2 s, then 8 s. */
export const LOCATION_RETRY_BACKOFF_MS: readonly number[] = [2000, 8000];

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** The bare response of an outer envelope; a body that already is one passes through. */
const responseOf = (envelope: Record<string, unknown>): Record<string, unknown> =>
  isObject(envelope["response"]) ? envelope["response"] : envelope;

const isUnauthorized = (error: unknown): boolean => error instanceof UpstreamError && error.httpStatus === 401;

const isLocationGate = (error: unknown): boolean =>
  error instanceof UpstreamError && error.httpStatus === 400 && error.body.includes("User location is not supported");

export class RelayAgyUpstream extends RelayAgyUpstreamPort {
  private trajectory: Promise<TrajectoryState> | undefined;

  constructor(
    private readonly api: AntigravityApiPort,
    private readonly session: AntigravitySessionPort,
    private readonly state: AntigravityStatePort,
    private readonly random: RandomPort,
    private readonly clock: ClockPort,
    private readonly timer: TimerPort,
    private readonly logger: LoggerPort,
    private readonly locationBackoffMs: readonly number[] = LOCATION_RETRY_BACKOFF_MS,
  ) {
    super();
  }

  async *stream(input: RelayUpstreamInput): AsyncIterable<Record<string, unknown>> {
    const trajectory = await this.init();
    const snapshot = trajectory.begin(input.modelWireId, input.modelEnum, input.turns);
    const body = input.build(snapshot);
    let rotatedOnce = false;
    let locationRetries = 0;
    let pinned: ActiveAccount | undefined;
    for (;;) {
      const active = pinned ?? (await this.session.active());
      pinned = undefined;
      const project = active.account.activeProjectId ?? active.account.projectIds[0];
      if (project === undefined) throw new ProviderAuthRequiredError("relay-agy", `account ${active.id} has no project assigned`);
      let yielded = false;
      try {
        const envelopes = this.api.streamGenerate({ project, requestId: snapshot.requestId, body, modelWireId: input.modelWireId }, active.account.tokens, input.signal);
        for await (const envelope of envelopes) {
          yielded = true;
          yield responseOf(envelope);
        }
        trajectory.complete();
        return;
      } catch (error) {
        if (isUnauthorized(error) && !rotatedOnce && !yielded && active.account.tokens.refreshToken !== undefined) {
          rotatedOnce = true;
          pinned = await this.session.forceRenew(active);
          this.logger.info("relay-agy: rotated token after 401");
          continue;
        }
        if (isLocationGate(error) && !yielded && locationRetries < this.locationBackoffMs.length) {
          const backoff = this.locationBackoffMs[locationRetries]!;
          locationRetries += 1;
          this.logger.warn(`relay-agy: transient upstream geo gate; retry ${locationRetries}/${this.locationBackoffMs.length} after ${backoff}ms`);
          await this.timer.sleep(backoff);
          continue;
        }
        throw error;
      }
    }
  }

  private init(): Promise<TrajectoryState> {
    this.trajectory ??= this.state
      .sessionId()
      .then((sessionId) => new TrajectoryState({ sessionUuid: this.random.uuid(), sessionId, uuid: () => this.random.uuid(), now: () => this.clock.now() }));
    return this.trajectory;
  }
}
