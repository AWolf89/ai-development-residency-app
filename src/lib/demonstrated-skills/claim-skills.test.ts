import { describe, it, expect } from "vitest";
import { skillsForClaim } from "./claim-skills";
import type { Claim } from "@/lib/claims/types";
import type { TagsByFile } from "./types";

/** A claim stub — `skillsForClaim` reads `sourceFileIds` and the backing record `id`. */
function claim(sourceFileIds: string[], id = "rec"): Claim {
  return { id, sourceFileIds } as unknown as Claim;
}

describe("skillsForClaim", () => {
  it("returns the distinct 'skills' tags on a claim's source files, sorted alphabetically", () => {
    const tags: TagsByFile = {
      f1: [
        { name: "Stakeholder Management", entityType: "skills" },
        { name: "Facilitation", entityType: "skills" },
      ],
      f2: [{ name: "Accessibility", entityType: "skills" }],
    };
    expect(skillsForClaim(claim(["f1", "f2"]), tags)).toEqual([
      "Accessibility",
      "Facilitation",
      "Stakeholder Management",
    ]);
  });

  it("ignores non-'skills' entity types (duties, activities, occupations, deliverables)", () => {
    const tags: TagsByFile = {
      f1: [
        { name: "Facilitation", entityType: "skills" },
        { name: "Run the stand-up", entityType: "activities" },
        { name: "Product Manager", entityType: "occupation" },
        { name: "Launch plan", entityType: "deliverables" },
      ],
    };
    expect(skillsForClaim(claim(["f1"]), tags)).toEqual(["Facilitation"]);
  });

  it("de-duplicates the same skill across and within files, case-insensitively (first display wins)", () => {
    const tags: TagsByFile = {
      f1: [{ name: "Facilitation", entityType: "skills" }],
      f2: [{ name: "facilitation", entityType: "skills" }],
    };
    expect(skillsForClaim(claim(["f1", "f2"]), tags)).toEqual(["Facilitation"]);
  });

  it("skips blank/whitespace-only skill names", () => {
    const tags: TagsByFile = {
      f1: [
        { name: "   ", entityType: "skills" },
        { name: "Facilitation", entityType: "skills" },
      ],
    };
    expect(skillsForClaim(claim(["f1"]), tags)).toEqual(["Facilitation"]);
  });

  it("returns an empty list when the claim has no skill-tagged source files (AC3)", () => {
    const tags: TagsByFile = {
      f1: [{ name: "Run the stand-up", entityType: "activities" }],
    };
    expect(skillsForClaim(claim(["f1"]), tags)).toEqual([]);
    // No tags for the file at all.
    expect(skillsForClaim(claim(["missing"]), tags)).toEqual([]);
    // No source files at all.
    expect(skillsForClaim(claim([]), tags)).toEqual([]);
  });

  it("trims surrounding whitespace from the display name", () => {
    const tags: TagsByFile = {
      f1: [{ name: "  Facilitation  ", entityType: "skills" }],
    };
    expect(skillsForClaim(claim(["f1"]), tags)).toEqual(["Facilitation"]);
  });

  it("reads tags keyed by the claim's backing record id for a fileless interview record (AC6)", () => {
    // A self-reported record has no source file; its skills are keyed by the record id (= claim.id).
    const tags: TagsByFile = {
      "rec-1": [
        { name: "Stakeholder Management", entityType: "skills" },
        { name: "Facilitation", entityType: "skills" },
      ],
    };
    expect(skillsForClaim(claim([], "rec-1"), tags)).toEqual([
      "Facilitation",
      "Stakeholder Management",
    ]);
  });

  it("unions a claim's record-id tags with its source-file tags, de-duplicated", () => {
    const tags: TagsByFile = {
      f1: [{ name: "Facilitation", entityType: "skills" }],
      "rec-2": [
        { name: "Accessibility", entityType: "skills" },
        { name: "facilitation", entityType: "skills" }, // dup of the file tag (case-insensitive)
      ],
    };
    expect(skillsForClaim(claim(["f1"], "rec-2"), tags)).toEqual([
      "Accessibility",
      "Facilitation",
    ]);
  });
});
