import { describe, it, expect } from "vitest";
import { competenciesForClaim, buildCompetenciesByClaim } from "./derive";
import type { Claim } from "@/lib/claims/types";
import type { TagsByFile } from "@/lib/demonstrated-skills/types";

function claim(overrides: Partial<Claim> = {}): Claim {
  return {
    id: "c1",
    claimId: "claim-1",
    title: "A claim",
    decision: null,
    category: null,
    isMetric: false,
    status: "recollection",
    lifecycle: "needs_investigation",
    sourceFileIds: [],
    sourceCount: 0,
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    history: [],
    usage: { requirementMatches: 0, fromInterview: false },
    ...overrides,
  };
}

function skillTag(name: string) {
  return { name, entityType: "skills" };
}

describe("competenciesForClaim", () => {
  it("rolls a claim's grounded skill tags up to their distinct competencies", () => {
    // "Vision Formation" → leadership, "Backlog Management" → delivery.
    const c = claim({ sourceFileIds: ["f1"] });
    const tags: TagsByFile = {
      f1: [skillTag("Vision Formation"), skillTag("Backlog Management")],
    };
    expect(competenciesForClaim(c, tags)).toEqual(["leadership", "delivery"]);
  });

  it("returns competencies in the fixed facet order regardless of tag order", () => {
    const c = claim({ sourceFileIds: ["f1"] });
    const tags: TagsByFile = {
      // technical first, leadership last — output must still be facet order.
      f1: [skillTag("Prototyping"), skillTag("Vision Formation")],
    };
    expect(competenciesForClaim(c, tags)).toEqual(["leadership", "technical"]);
  });

  it("de-duplicates: several skills in one competency count once", () => {
    const c = claim({ sourceFileIds: ["f1", "f2"] });
    const tags: TagsByFile = {
      f1: [skillTag("Prototyping")],
      f2: [skillTag("Typography"), skillTag("Graphic Design")],
    };
    expect(competenciesForClaim(c, tags)).toEqual(["technical"]);
  });

  it("ignores non-skill framework tags (only 'skills' roll up)", () => {
    const c = claim({ sourceFileIds: ["f1"] });
    const tags: TagsByFile = {
      f1: [
        { name: "UX Researcher", entityType: "job-functions" },
        skillTag("Stakeholder Management"),
      ],
    };
    expect(competenciesForClaim(c, tags)).toEqual(["stakeholders"]);
  });

  it("skips a 'skills' tag whose name is not a known framework skill (rolls up to nothing)", () => {
    const c = claim({ sourceFileIds: ["f1"] });
    const tags: TagsByFile = {
      f1: [skillTag("Some Off-Framework Skill"), skillTag("Prototyping")],
    };
    expect(competenciesForClaim(c, tags)).toEqual(["technical"]);
  });

  it("is empty when the claim has no skill-tagged source files and no override (→ Unfiled)", () => {
    expect(competenciesForClaim(claim(), {})).toEqual([]);
    const c = claim({ sourceFileIds: ["f1"] });
    expect(competenciesForClaim(c, { f1: [] })).toEqual([]);
  });

  it("derives competencies from an interview record's own tags, keyed by its backing record id (AC6)", () => {
    // A self-reported interview record has no source file; its answer text is tagged against the
    // framework on accept and keyed in the map by the record id (= claim.id), so it must populate
    // its facets instead of only "Unfiled".
    const c = claim({ id: "rec-1", sourceFileIds: [] });
    const tags: TagsByFile = {
      "rec-1": [skillTag("Vision Formation"), skillTag("Prototyping")],
    };
    expect(competenciesForClaim(c, tags)).toEqual(["leadership", "technical"]);
  });

  it("unions an interview record's own tags with its source-file tags", () => {
    const c = claim({ id: "rec-2", sourceFileIds: ["f1"] });
    const tags: TagsByFile = {
      f1: [skillTag("Prototyping")], // technical, from a file
      "rec-2": [skillTag("Stakeholder Management")], // stakeholders, from the record itself
    };
    expect(competenciesForClaim(c, tags)).toEqual([
      "stakeholders",
      "technical",
    ]);
  });

  it("unions the stored category as a user override on top of the derived set (AC7)", () => {
    // Evidence rolls up to technical; the user also filed it under leadership.
    const c = claim({ sourceFileIds: ["f1"], category: "leadership" });
    const tags: TagsByFile = { f1: [skillTag("Prototyping")] };
    expect(competenciesForClaim(c, tags)).toEqual(["leadership", "technical"]);
  });

  it("a manual override alone gives a claim with no skill tags a competency", () => {
    const c = claim({ category: "delivery" });
    expect(competenciesForClaim(c, {})).toEqual(["delivery"]);
  });

  it("does not double-count when the override equals a derived competency", () => {
    const c = claim({ sourceFileIds: ["f1"], category: "technical" });
    const tags: TagsByFile = { f1: [skillTag("Prototyping")] };
    expect(competenciesForClaim(c, tags)).toEqual(["technical"]);
  });
});

describe("buildCompetenciesByClaim", () => {
  it("keys each claim's competencies by claim.id", () => {
    const claims = [
      claim({ id: "a", sourceFileIds: ["f1"] }),
      claim({ id: "b", sourceFileIds: ["f2"] }),
      claim({ id: "c" }),
    ];
    const tags: TagsByFile = {
      f1: [skillTag("Stakeholder Management")],
      f2: [skillTag("Prototyping"), skillTag("Vision Formation")],
    };
    expect(buildCompetenciesByClaim(claims, tags)).toEqual({
      a: ["stakeholders"],
      b: ["leadership", "technical"],
      c: [],
    });
  });
});
