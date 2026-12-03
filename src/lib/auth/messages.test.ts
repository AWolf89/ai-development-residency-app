import { describe, it, expect } from "vitest";
import { authErrorMessage, authNoticeMessage } from "./messages";

describe("auth redirect messages", () => {
  it("resolves known error and notice codes to fixed text", () => {
    expect(authErrorMessage("expired_link")).toMatch(/invalid or has expired/i);
    expect(authErrorMessage("invalid_reset")).toMatch(/reset link/i);
    expect(authErrorMessage("oauth_failed")).toMatch(/google sign-in/i);
    expect(authNoticeMessage("password_updated")).toMatch(/log in/i);
  });

  it("returns undefined for an unknown or missing code (no reflected text)", () => {
    expect(authErrorMessage("Call 555-1234 to verify")).toBeUndefined();
    expect(authErrorMessage(undefined)).toBeUndefined();
    expect(authNoticeMessage("arbitrary text")).toBeUndefined();
    expect(authNoticeMessage(undefined)).toBeUndefined();
  });
});
