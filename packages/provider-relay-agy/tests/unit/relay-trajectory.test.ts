// Unit tier: relay-trajectory.ts — every branch of the ported trajectory state.
import { describe, expect, test } from "bun:test";
import {
  defaultFamilyOf,
  isContinuation,
  TrajectoryState,
  type RelayTurn,
} from "@accounts-proxy/provider-relay-agy/domain/relay-trajectory.ts";

const user = (text: string): RelayTurn => ({ role: "user", text });
const assistant = (text: string): RelayTurn => ({ role: "assistant", text });
const tool = (text: string): RelayTurn => ({ role: "tool", text });

describe("isContinuation", () => {
  test("the same first user turn with a list that did not shrink continues", () => {
    expect(isContinuation("hello|2", [user("hello"), assistant("hi")])).toBe(true);
    expect(isContinuation("hello|2", [user("hello"), assistant("hi"), user("more")])).toBe(true);
    expect(isContinuation("hello|1", [user(" hello "), assistant("hi")])).toBe(true);
  });

  test("a different first user turn or a shrunk list starts a new trajectory", () => {
    expect(isContinuation("hello|2", [user("other"), assistant("hi")])).toBe(false);
    expect(isContinuation("hello|3", [user("hello"), assistant("hi")])).toBe(false);
  });

  test("a conversation with no user turn has an empty first-user text", () => {
    expect(isContinuation("|1", [assistant("hi")])).toBe(true);
    expect(isContinuation("|2", [assistant("hi")])).toBe(false);
  });

});

describe("defaultFamilyOf", () => {
  test("classifies by the wire id prefix, case-insensitively", () => {
    expect(defaultFamilyOf("gemini-4-hydrogen")).toBe("gemini");
    expect(defaultFamilyOf("Gemini-4-Hydrogen")).toBe("gemini");
    expect(defaultFamilyOf("claude-sonnet-5-5-low")).toBe("claude");
    expect(defaultFamilyOf("gpt-oss-120b-medium")).toBe("other");
  });
});

describe("TrajectoryState", () => {
  const deps = (uuids: string[]) => {
    let index = 0;
    let time = 1_700_000_000_000;
    return {
      sessionUuid: "session-uuid",
      sessionId: "42",
      uuid: () => uuids[index++]!,
      now: () => time++,
    };
  };

  test("a first turn emits step 2 with the five-segment requestId and no last_execution_id", () => {
    const state = new TrajectoryState(deps(["trajectory-uuid"]));
    const snapshot = state.begin("gemini-4-hydrogen", "MODEL_PLACEHOLDER_M318", [user("hello")]);
    expect(snapshot).toEqual({
      requestId: "agent/session-uuid/1700000000000/trajectory-uuid/3",
      sessionId: "42",
      labels: {
        last_step_index: "2",
        model_enum: "MODEL_PLACEHOLDER_M318",
        trajectory_id: "trajectory-uuid",
        used_claude: "false",
        used_claude_conservative: "false",
        used_non_gemini_model: "false",
      },
    });
  });

  test("complete advances the step counter by 3 then by 2", () => {
    const state = new TrajectoryState(deps(["trajectory-uuid"]));
    state.begin("gemini-4-hydrogen", "M", [user("hello")]);
    state.complete();
    expect(state.begin("gemini-4-hydrogen", "M", [user("hello"), assistant("hi")]).labels.last_step_index).toBe("5");
    state.complete();
    expect(state.begin("gemini-4-hydrogen", "M", [user("hello"), assistant("hi"), user("more")]).labels.last_step_index).toBe("7");
  });

  test("a continuation rotates last_execution_id on a non-tool turn and keeps the trajectory", () => {
    const state = new TrajectoryState(deps(["trajectory-uuid", "execution-uuid"]));
    state.begin("gemini-4-hydrogen", "M", [user("hello")]);
    const second = state.begin("gemini-4-hydrogen", "M", [user("hello"), assistant("hi")]);
    expect(second.labels.trajectory_id).toBe("trajectory-uuid");
    expect(second.labels.last_execution_id).toBe("execution-uuid");
    expect(Object.keys(second.labels)[0]).toBe("last_execution_id");
  });

  test("a tool continuation keeps the previous last_execution_id", () => {
    const state = new TrajectoryState(deps(["trajectory-uuid", "execution-uuid"]));
    state.begin("gemini-4-hydrogen", "M", [user("hello")]);
    state.begin("gemini-4-hydrogen", "M", [user("hello"), assistant("call"), tool("result")]);
    const third = state.begin("gemini-4-hydrogen", "M", [user("hello"), assistant("call"), tool("result"), assistant("done")]);
    expect(third.labels.last_execution_id).toBe("execution-uuid");
  });

  test("a different first user turn starts a new trajectory and clears the model flags", () => {
    const state = new TrajectoryState(deps(["first-uuid", "second-uuid"]));
    state.begin("claude-sonnet-5-5-low", "M", [user("hello")]);
    const restarted = state.begin("gemini-4-hydrogen", "M", [user("other")]);
    expect(restarted.labels.trajectory_id).toBe("second-uuid");
    expect(restarted.labels.used_claude).toBe("false");
    expect(restarted.labels.used_claude_conservative).toBe("false");
    expect(restarted.labels.used_non_gemini_model).toBe("false");
  });

  test("a Claude model sets all three model flags, and a continuation keeps them", () => {
    const state = new TrajectoryState(deps(["trajectory-uuid"]));
    const first = state.begin("claude-sonnet-5-5-low", "M", [user("hello")]);
    expect([first.labels.used_claude, first.labels.used_claude_conservative, first.labels.used_non_gemini_model]).toEqual(["true", "true", "true"]);
    const second = state.begin("claude-sonnet-5-5-low", "M", [user("hello"), assistant("hi")]);
    expect(second.labels.used_non_gemini_model).toBe("true");
  });

  test("a non-Gemini, non-Claude model sets only used_non_gemini_model", () => {
    const state = new TrajectoryState(deps(["trajectory-uuid"]));
    const snapshot = state.begin("gpt-oss-120b-medium", "M", [user("hello")]);
    expect([snapshot.labels.used_claude, snapshot.labels.used_claude_conservative, snapshot.labels.used_non_gemini_model]).toEqual(["false", "false", "true"]);
  });

  test("a Gemini model sets no model flag", () => {
    const state = new TrajectoryState(deps(["trajectory-uuid"]));
    const snapshot = state.begin("gemini-4-hydrogen", "M", [user("hello")]);
    expect(snapshot.labels.used_non_gemini_model).toBe("false");
  });

  test("an injected family function overrides the default classifier", () => {
    const state = new TrajectoryState({ ...deps(["trajectory-uuid"]), familyOf: () => "claude" });
    expect(state.begin("gemini-4-hydrogen", "M", [user("hello")]).labels.used_claude).toBe("true");
  });
});
