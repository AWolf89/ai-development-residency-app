import { describe, it, expect } from "vitest";
import { buildSummaryContext, hasEvidence, toEvidenceItem } from "./context";
import type { Claim } from "@/lib/claims/types";
import type { SummaryEvidenceItem } from "./types";

function claim(partial: Partial<Claim>): Claim {
  return {
    id: "rec-1",
    claimId: "claim-1",
    title: "Led the migration",
    decision: "Chose a blue/green rollout",
    category: "leadership",
    isMetric: false,
    status: "evidence_linked",
    lifecycle: "supported",
    sourceFileIds: [],
    sourceCount: 0,
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    history: [],
    usage: { requirementMatches: 0, fromInterview: false },
    ...partial,
  };
}

describe("hasEvidence", () => {
  it("is false with no claims (drives the placeholder, AC3)", () => {
    expect(hasEvidence([])).toBe(false);
  });
  it("is true with at least one claim", () => {
    expect(hasEvidence([claim({})])).toBe(true);
  });
});

describe("toEvidenceItem", () => {
  it("projects a claim to just the grounding fields and flags file-backed evidence", () => {
    const item = toEvidenceItem(
      claim({
        status: "evidence_linked",
        title: "Shipped v2",
        decision: "Cut scope",
      })
    );
    expect(item).toEqual<SummaryEvidenceItem>({
      title: "Shipped v2",
      decision: "Cut scope",
      category: "leadership",
      evidenceLinked: true,
    });
  });
  it("marks a recollection claim as not file-backed", () => {
    expect(
      toEvidenceItem(claim({ status: "recollection" })).evidenceLinked
    ).toBe(false);
  });
});

describe("buildSummaryContext", () => {
  it("renders a numbered line per item with decision, area, and backing", () => {
    const text = buildSummaryContext([
      {
        title: "Led the migration",
        decision: "Chose blue/green",
        category: "leadership",
        evidenceLinked: true,
      },
      {
        title: "Mentored two juniors",
        decision: null,
        category: null,
        evidenceLinked: false,
      },
    ]);
    expect(text).toContain(
      "1. Led the migration — decision: Chose blue/green — area: leadership — backed by a file"
    );
    expect(text).toContain("2. Mentored two juniors — from recollection");
    // No decision/area fragments leak for the second item.
    expect(text).not.toContain("2. Mentored two juniors — decision:");
  });

  it("returns an empty string for no items", () => {
    expect(buildSummaryContext([])).toBe("");
  });
});
