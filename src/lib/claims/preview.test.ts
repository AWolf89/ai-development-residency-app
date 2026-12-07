import { describe, it, expect } from "vitest";
import {
  buildClaimsPreview,
  CLAIMS_PREVIEW_LIMIT,
  CLAIMS_PREVIEW_MAX_NAMES,
} from "./preview";

function claims(n: number): { title: string }[] {
  return Array.from({ length: n }, (_, i) => ({ title: `Claim ${i + 1}` }));
}

describe("buildClaimsPreview", () => {
  it("shows at most the limit and counts the rest (AC1)", () => {
    const result = buildClaimsPreview(claims(8), 5);
    expect(result.shown).toHaveLength(5);
    expect(result.hiddenCount).toBe(3);
  });

  it("names hidden titles in the label, eliding past maxNames", () => {
    // 5 limit + 6 hidden; maxNames 4 → first four named, then "…".
    const result = buildClaimsPreview(claims(11), 5, 4);
    expect(result.hiddenCount).toBe(6);
    expect(result.hiddenLabel).toBe("Claim 6, Claim 7, Claim 8, Claim 9…");
  });

  it("names every hidden title with no ellipsis when they fit", () => {
    const result = buildClaimsPreview(claims(7), 5, 4);
    expect(result.hiddenCount).toBe(2);
    expect(result.hiddenLabel).toBe("Claim 6, Claim 7");
  });

  it("hides nothing when the list is within the limit (non-happy)", () => {
    const result = buildClaimsPreview(claims(3), 5);
    expect(result.shown).toHaveLength(3);
    expect(result.hiddenCount).toBe(0);
    expect(result.hiddenLabel).toBe("");
  });

  it("treats a non-positive limit as 'show all'", () => {
    const result = buildClaimsPreview(claims(4), 0);
    expect(result.shown).toHaveLength(4);
    expect(result.hiddenCount).toBe(0);
  });

  it("exposes sensible defaults", () => {
    expect(CLAIMS_PREVIEW_LIMIT).toBe(5);
    expect(CLAIMS_PREVIEW_MAX_NAMES).toBe(4);
    // Default limit applies when omitted.
    expect(buildClaimsPreview(claims(6)).hiddenCount).toBe(1);
  });
});
