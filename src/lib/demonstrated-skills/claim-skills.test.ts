import { describe, it, expect } from "vitest";
import { skillsForClaim } from "./claim-skills";
import type { Claim } from "@/lib/claims/types";
import type { TagsByFile } from "./types";

/** A claim stub — `skillsForClaim` only reads `sourceFileIds`. */
function claim(sourceFileIds: string[]): Claim {
  return { sourceFileIds } as unknown as Claim;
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
});
