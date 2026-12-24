import { describe, expect, test } from "bun:test";
import { ANTIGRAVITY_PROFILE } from "@accounts-proxy/provider-antigravity/domain/client-profile.ts";
import { MODEL_LIST_USER_AGENT, USER_AGENT } from "@accounts-proxy/provider-antigravity/domain/constants.ts";

describe("Antigravity 2.42.0 hub client profile (measured capture)", () => {
  test("profile constants match the installed 2.42.0 hub client on macOS arm64", () => {
    expect(ANTIGRAVITY_PROFILE.version).toBe("2.42.0");
    expect(ANTIGRAVITY_PROFILE.ideType).toBe("ANTIGRAVITY");
    expect(ANTIGRAVITY_PROFILE.ideVersion).toBe("2.42.0");
    expect(ANTIGRAVITY_PROFILE.ideName).toBe("antigravity");
    expect(ANTIGRAVITY_PROFILE.osType).toBe("darwin");
    expect(ANTIGRAVITY_PROFILE.arch).toBe("arm64");
    expect(ANTIGRAVITY_PROFILE.userAgent).toBe("antigravity/hub/2.42.0 (aidev_client; os_type=darwin; arch=arm64; cl=1047352452)");
  });

  test("model-list User-Agent is the measured 2.42.0 hub string", () => {
    expect(MODEL_LIST_USER_AGENT).toBe("antigravity/hub/2.42.0 (aidev_client; os_type=darwin; arch=arm64; cl=1047352452)");
    expect(USER_AGENT).toBe("antigravity/hub/2.42.0 (aidev_client; os_type=darwin; arch=arm64; cl=1047352452)");
  });
});
