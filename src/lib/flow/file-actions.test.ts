import { describe, it, expect } from "vitest";
import { buildEvidenceHref, coverageLabel } from "./file-actions";

describe("buildEvidenceHref — the single-file flow launch URL (card 56, ADR-0036)", () => {
  it("targets /dashboard/flow with the file as ?file=", () => {
    expect(buildEvidenceHref("abc-123")).toBe("/dashboard/flow?file=abc-123");
  });

  it("encodes a file id that contains URL-significant characters", () => {
    // Defensive: a real id is a UUID, but the launcher must never emit a broken query string.
    expect(buildEvidenceHref("a b&c=d")).toBe(
      "/dashboard/flow?file=a%20b%26c%3Dd"
    );
  });
});

describe("coverageLabel — the per-file covered indicator (card 56, AC4)", () => {
  it("reads 'Covered' once a file has finished a run", () => {
    expect(coverageLabel(true)).toBe("Covered");
  });

  it("reads 'Not started' before any run completes", () => {
    expect(coverageLabel(false)).toBe("Not started");
  });
});
