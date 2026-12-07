import { describe, it, expect } from "vitest";
import { findingDisplay, isNullEvidence } from "./presentation";
import type { Finding } from "./types";

function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    requirementId: "req-1",
    verdict: "met",
    rationale: "Demonstrated by the attached report.",
    citations: [{ source: "evidence", id: "e1", title: "Quarterly report" }],
    confidence: "high",
    searchCount: 2,
    ...overrides,
  };
}

describe("isNullEvidence (audit F6)", () => {
  it("is true for a gap verdict with no citations (budget exhausted, nothing found)", () => {
    expect(isNullEvidence(makeFinding({ verdict: "gap", citations: [] }))).toBe(
      true
    );
  });

  it("is false for a cited gap (a gap that actually pointed at something)", () => {
    expect(isNullEvidence(makeFinding({ verdict: "gap" }))).toBe(false);
  });

  it("is false for met/partial verdicts even if citations were somehow empty", () => {
    expect(isNullEvidence(makeFinding({ verdict: "met", citations: [] }))).toBe(
      false
    );
    expect(
      isNullEvidence(makeFinding({ verdict: "partial", citations: [] }))
    ).toBe(false);
  });
});

describe("findingDisplay (audit F6)", () => {
  it("reframes a null-evidence finding as Unverified and suppresses confidence", () => {
    // Even with confidence carried over as "high" from an earlier step, a nothing-found
    // result must not read "Development opportunity · High confidence".
    const display = findingDisplay(
      makeFinding({ verdict: "gap", citations: [], confidence: "high" })
    );
    expect(display.category.category).toBe("unverified");
    expect(display.category.label).toBe("Unverified");
    expect(display.category.tone).toBe("orange");
    expect(display.confidenceText).toBeNull();
  });

  it("keeps a cited met finding as Demonstrated with its confidence", () => {
    const display = findingDisplay(
      makeFinding({ verdict: "met", confidence: "high" })
    );
    expect(display.category.category).toBe("demonstrated");
    expect(display.category.label).toBe("Demonstrated");
    expect(display.confidenceText).toBe("Confidence: High");
  });

  it("keeps a cited partial finding as Partially demonstrated with its confidence", () => {
    const display = findingDisplay(
      makeFinding({ verdict: "partial", confidence: "medium" })
    );
    expect(display.category.category).toBe("partial");
    expect(display.category.label).toBe("Partially demonstrated");
    expect(display.confidenceText).toBe("Confidence: Medium");
  });

  it("keeps a cited gap as Development opportunity with its confidence", () => {
    const display = findingDisplay(
      makeFinding({ verdict: "gap", confidence: "low" })
    );
    expect(display.category.category).toBe("development");
    expect(display.category.label).toBe("Development opportunity");
    expect(display.confidenceText).toBe("Confidence: Low");
  });
});
