import { describe, it, expect } from "vitest";
import { safeNextPath } from "./redirect";

// Pure-logic unit tests (Humble Object): canned inputs, no framework.
describe("safeNextPath", () => {
  it("allows a plain root-relative path", () => {
    expect(safeNextPath("/reset-password")).toBe("/reset-password");
    expect(safeNextPath("/dashboard?tab=1")).toBe("/dashboard?tab=1");
  });

  it("falls back for a non-string", () => {
    expect(safeNextPath(null)).toBe("/dashboard");
    expect(safeNextPath(undefined)).toBe("/dashboard");
  });

  it("falls back for a path that is not root-relative", () => {
    expect(safeNextPath("dashboard")).toBe("/dashboard");
    expect(safeNextPath("https://evil.example.com")).toBe("/dashboard");
  });

  it("rejects protocol-relative and backslash open-redirect tricks", () => {
    expect(safeNextPath("//evil.example.com")).toBe("/dashboard");
    expect(safeNextPath("/\\evil.example.com")).toBe("/dashboard");
  });

  it("honours a custom fallback", () => {
    expect(safeNextPath(null, "/login")).toBe("/login");
    expect(safeNextPath("//evil.example.com", "/login")).toBe("/login");
  });
});
