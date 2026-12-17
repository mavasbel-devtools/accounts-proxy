// Port of opencode-antigravity-auth @ 5c6f7c2 domain/services/TrajectoryStateService.ts through the measured
// antigravity port (packages/provider-antigravity/src/domain/trajectory.ts, copied here with provenance because
// provider-relay-agy must not import another provider's domain). Wire laws preserved verbatim (AGENTS.md §3):
// 5-segment requestId, per-install int64 sessionId as an exact decimal string (never Number()), ordered labels,
// step cadence 2,5,7,9,…, last_execution_id rotation. Pure: randomness and time arrive as functions; the persisted
// sessionId is supplied by the caller.
//
// The sessionId's signed-int64 shape is guaranteed by its only producer, `AntigravityState.loadOrMintSession`
// (packages/provider-antigravity/src/adapters/outbound/antigravity-state.ts): it validates the stored value with
// `isSessionId` and mints a fresh one otherwise, so every snapshot already carries a valid decimal string. This
// module therefore neither mints nor re-validates one (the former relay copies of both were never reached by a
// daemon: A15 measured the guards' refusal branches uncovered).
//
// Evidence: docs/reference/2026-12-13-12-42-client-relay-control-points.md (trajectory labels, requestId, step
// counter); tests/fixtures/captures/p0-live/ (captured envelopes). Covers the measured S seam
// `local Backend.SendUserCascadeMessage` (0x1037f7e50): the cascade builder reads these labels.

/** The conversation shape the trajectory sees; translators (step 4) produce it. */
export type RelayTurn = {
  readonly role: "user" | "assistant" | "system" | "tool";
  readonly text: string;
};

export type ModelFamily = "gemini" | "claude" | "other";

/** Exact captured key order: last_execution_id (when present) first. */
export type TrajectoryLabels = {
  readonly last_execution_id?: string;
  readonly last_step_index: string;
  readonly model_enum: string;
  readonly trajectory_id: string;
  readonly used_claude: string;
  readonly used_claude_conservative: string;
  readonly used_non_gemini_model: string;
};

export type TrajectorySnapshot = { readonly requestId: string; readonly sessionId: string; readonly labels: TrajectoryLabels };

function firstUserText(messages: readonly RelayTurn[]): string {
  for (const m of messages) if (m.role === "user") return m.text.trim();
  return "";
}

const signatureOf = (messages: readonly RelayTurn[]): string => `${firstUserText(messages)}|${messages.length}`;

/** The message count of a signature this class wrote (`<first user turn>|<count>`); it is always a number. */
function countOf(sig: string): number {
  return Number(sig.split("|")[1]);
}

/** Same trajectory iff the same first user turn AND the list did not shrink (`messages` is never empty: the cells
 * send at least one turn). */
export function isContinuation(prev: string, messages: readonly RelayTurn[]): boolean {
  return prev.startsWith(`${firstUserText(messages)}|`) && messages.length >= countOf(prev);
}

export function defaultFamilyOf(wireId: string): ModelFamily {
  const id = wireId.toLowerCase();
  if (id.startsWith("gemini")) return "gemini";
  if (id.startsWith("claude")) return "claude";
  return "other";
}

type Conversation = {
  readonly trajectoryUuid: string;
  stepCounter: number;
  completedStreams: number;
  usedClaude: boolean;
  usedClaudeConservative: boolean;
  usedNonGeminiModel: boolean;
  lastExecutionId: string | undefined;
  hasEmittedFirst: boolean;
  lastSignature: string;
};

export type TrajectoryDeps = {
  /** requestId segment 2: one uuid per process launch. */
  readonly sessionUuid: string;
  /** Persisted per-install int64 decimal string. */
  readonly sessionId: string;
  readonly uuid: () => string;
  readonly now: () => number;
  readonly familyOf?: (wireId: string) => ModelFamily;
};

export class TrajectoryState {
  private conversation: Conversation | undefined;
  private readonly familyOf: (wireId: string) => ModelFamily;

  constructor(private readonly deps: TrajectoryDeps) {
    this.familyOf = deps.familyOf ?? defaultFamilyOf;
  }

  begin(modelWireId: string, modelEnum: string, messages: readonly RelayTurn[]): TrajectorySnapshot {
    const family = this.familyOf(modelWireId);
    const sig = signatureOf(messages);
    if (this.conversation === undefined || !isContinuation(this.conversation.lastSignature, messages)) {
      this.conversation = {
        trajectoryUuid: this.deps.uuid(),
        stepCounter: 2,
        completedStreams: 0,
        usedClaude: false,
        usedClaudeConservative: false,
        usedNonGeminiModel: false,
        lastExecutionId: undefined,
        hasEmittedFirst: false,
        lastSignature: sig,
      };
    }
    const conv = this.conversation;
    conv.lastSignature = sig;
    if (family === "claude") {
      conv.usedClaude = true;
      conv.usedClaudeConservative = true;
      conv.usedNonGeminiModel = true;
    } else if (family === "other") {
      conv.usedNonGeminiModel = true;
    }
    const isToolContinuation = messages[messages.length - 1]!.role === "tool";
    if (conv.hasEmittedFirst) {
      if (!isToolContinuation) conv.lastExecutionId = this.deps.uuid();
    } else {
      conv.hasEmittedFirst = true;
      conv.lastExecutionId = undefined;
    }
    const labels: TrajectoryLabels = {
      last_step_index: String(conv.stepCounter),
      model_enum: modelEnum,
      trajectory_id: conv.trajectoryUuid,
      used_claude: String(conv.usedClaude),
      used_claude_conservative: String(conv.usedClaudeConservative),
      used_non_gemini_model: String(conv.usedNonGeminiModel),
    };
    return {
      requestId: `agent/${this.deps.sessionUuid}/${this.deps.now()}/${conv.trajectoryUuid}/${conv.stepCounter + 1}`,
      sessionId: this.deps.sessionId,
      labels: conv.lastExecutionId !== undefined ? { last_execution_id: conv.lastExecutionId, ...labels } : labels,
    };
  }

  /** After a completed stream (always preceded by begin): step counter +3 the first time, then +2. */
  complete(): void {
    const conv = this.conversation!;
    conv.stepCounter += conv.completedStreams === 0 ? 3 : 2;
    conv.completedStreams += 1;
  }
}
