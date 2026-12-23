import { describe, expect, test } from "bun:test";
import { ANTIGRAVITY_PROFILE } from "@accounts-proxy/provider-antigravity/domain/client-profile.ts";
import { MODEL_LIST_USER_AGENT, USER_AGENT } from "@accounts-proxy/provider-antigravity/domain/constants.ts";

describe("Antigravity 1.107.0 client profile (recon parity)", () => {
  test("profile constants match official 1.107.0 release on Linux", () => {
    expect(ANTIGRAVITY_PROFILE.version).toBe("2.5.5");
    expect(ANTIGRAVITY_PROFILE.ideType).toBe("ANTIGRAVITY");
    expect(ANTIGRAVITY_PROFILE.ideVersion).toBe("2.5.5");
    expect(ANTIGRAVITY_PROFILE.ideName).toBe("antigravity");
    expect(ANTIGRAVITY_PROFILE.osType).toBe("linux");
    expect(ANTIGRAVITY_PROFILE.arch).toBe("amd64");
    expect(ANTIGRAVITY_PROFILE.userAgent).toBe("antigravity/ide/2.5.5 (aidev_client; os_type=linux; arch=amd64)");
  });

  test("model-list User-Agent is the measured agy CLI string; IDE User-Agent is unchanged", () => {
    expect(MODEL_LIST_USER_AGENT).toBe("antigravity/cli/1.6.3 (aidev_client; os_type=linux; arch=amd64; cl=1050865876; auth_method=consumer)");
    expect(USER_AGENT).toBe("antigravity/ide/2.5.5 (aidev_client; os_type=linux; arch=amd64)");
    expect(MODEL_LIST_USER_AGENT).not.toBe(USER_AGENT);
  });
});
