import { describe, it, expect } from "vitest";
import {
  hasEnoughEvidence,
  toDiffEvidenceItem,
  buildDifferentiatorContext,
  resolveEvidence,
  normalizeText,
  buildSuggestions,
  type DiffEvidenceItem,
} from "./context";
import type { Claim } from "@/lib/claims/types";

function claim(id: string, title: string): Claim {
  return {
    id,
    title,
    decision: null,
    category: null,
    status: "recollection",
  } as unknown as Claim;
}

const ITEMS: DiffEvidenceItem[] = [
  {
    claimId: "c1",
    title: "Led the migration",
    decision: "Cut over in stages",
    category: "delivery",
    evidenceLinked: true,
  },
  {
    claimId: "c2",
    title: "Ran the design review",
    decision: null,
    category: "leadership",
    evidenceLinked: false,
  },
];

describe("hasEnoughEvidence", () => {
  it("is false below the threshold and true at or above it", () => {
    expect(hasEnoughEvidence([])).toBe(false);
    expect(hasEnoughEvidence([claim("c1", "a"), claim("c2", "b")])).toBe(false);
    expect(
      hasEnoughEvidence([claim("c1", "a"), claim("c2", "b"), claim("c3", "c")])
    ).toBe(true);
  });
});

describe("toDiffEvidenceItem", () => {
  it("keeps the record id and marks evidence-linked claims", () => {
    const item = toDiffEvidenceItem({
      id: "c9",
      title: "Shipped v2",
      decision: "Phased rollout",
      category: "delivery",
      status: "evidence_linked",
    } as unknown as Claim);
    expect(item).toEqual({
      claimId: "c9",
      title: "Shipped v2",
      decision: "Phased rollout",
      category: "delivery",
      evidenceLinked: true,
    });
  });
});

describe("buildDifferentiatorContext", () => {
  it("renders a 1-based numbered block with facet and backing", () => {
    const text = buildDifferentiatorContext(ITEMS);
    expect(text).toBe(
      [
        "1. Led the migration — decision: Cut over in stages — area: delivery — backed by a file",
        "2. Ran the design review — area: leadership — from recollection",
      ].join("\n")
    );
  });
});

describe("resolveEvidence", () => {
  it("maps 1-based numbers to claims, dropping out-of-range and duplicates", () => {
    expect(resolveEvidence(ITEMS, [1, 3, 1, 2])).toEqual([
      { claimId: "c1", title: "Led the migration" },
      { claimId: "c2", title: "Ran the design review" },
    ]);
  });
});

describe("buildSuggestions", () => {
  it("resolves evidence and drops ungrounded, rejected, accepted, and duplicate suggestions", () => {
    const generated = [
      { text: "Cross-team migration leadership", evidence: [1] },
      { text: "Invented strength", evidence: [99] }, // no valid evidence → dropped (AC1/AC3)
      { text: "cross-team migration leadership", evidence: [2] }, // dup (case) → dropped
      { text: "Already rejected", evidence: [1] }, // rejected → dropped (AC4)
      { text: "Already kept", evidence: [2] }, // accepted → dropped
      { text: "Design facilitation", evidence: [2] },
    ];
    const out = buildSuggestions(
      ITEMS,
      generated,
      ["already rejected"],
      [{ text: "Already kept", evidence: [{ claimId: "c2", title: "x" }] }],
      6
    );
    expect(out).toEqual([
      {
        id: "cross-team migration leadership",
        text: "Cross-team migration leadership",
        evidence: [{ claimId: "c1", title: "Led the migration" }],
      },
      {
        id: "design facilitation",
        text: "Design facilitation",
        evidence: [{ claimId: "c2", title: "Ran the design review" }],
      },
    ]);
  });

  it("caps the number of suggestions", () => {
    const generated = [
      { text: "One", evidence: [1] },
      { text: "Two", evidence: [1] },
      { text: "Three", evidence: [1] },
    ];
    expect(buildSuggestions(ITEMS, generated, [], [], 2)).toHaveLength(2);
  });
});

describe("normalizeText", () => {
  it("lowercases and trims", () => {
    expect(normalizeText("  Deep Focus  ")).toBe("deep focus");
  });
});
