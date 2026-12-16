import { describe, it, expect } from "vitest";
import { deriveDemonstratedSkills, claimsForSkill, parseSkill } from "./derive";
import type { Claim } from "@/lib/claims/types";
import type { TagsByFile } from "./types";

/** A claim stub — the derivation only reads `id` and `sourceFileIds`. */
function claim(id: string, sourceFileIds: string[]): Claim {
  return { id, sourceFileIds } as unknown as Claim;
}

describe("deriveDemonstratedSkills", () => {
  it("ranks skills by distinct backing-claim count, ties broken alphabetically", () => {
    const tags: TagsByFile = {
      f1: [
        { name: "Stakeholder Management", entityType: "skills" },
        { name: "Facilitation", entityType: "skills" },
      ],
      f2: [{ name: "Stakeholder Management", entityType: "skills" }],
      f3: [{ name: "Accessibility", entityType: "skills" }],
    };
    const claims = [
      claim("c1", ["f1"]), // Stakeholder Management, Facilitation
      claim("c2", ["f2"]), // Stakeholder Management
      claim("c3", ["f3"]), // Accessibility
    ];

    const skills = deriveDemonstratedSkills(claims, tags);

    expect(skills).toEqual([
      { name: "Stakeholder Management", backingClaimCount: 2 },
      // Accessibility and Facilitation both back 1 claim → alphabetical.
      { name: "Accessibility", backingClaimCount: 1 },
      { name: "Facilitation", backingClaimCount: 1 },
    ]);
  });

  it("counts only framework 'skills' tags, ignoring other entity types", () => {
    const tags: TagsByFile = {
      f1: [
        { name: "Facilitation", entityType: "skills" },
        { name: "Run the stand-up", entityType: "activities" },
        { name: "Product Manager", entityType: "occupation" },
      ],
    };
    const skills = deriveDemonstratedSkills([claim("c1", ["f1"])], tags);
    expect(skills).toEqual([{ name: "Facilitation", backingClaimCount: 1 }]);
  });

  it("counts a skill once per claim, de-duplicating across and within files (case-insensitively)", () => {
    const tags: TagsByFile = {
      f1: [{ name: "Facilitation", entityType: "skills" }],
      f2: [{ name: "facilitation", entityType: "skills" }],
    };
    // One claim backed by two files that both tag the same skill → counts once.
    const skills = deriveDemonstratedSkills([claim("c1", ["f1", "f2"])], tags);
    expect(skills).toEqual([{ name: "Facilitation", backingClaimCount: 1 }]);
  });

  it("keeps only the top `limit` skills", () => {
    const tags: TagsByFile = {
      f1: [
        { name: "Alpha", entityType: "skills" },
        { name: "Bravo", entityType: "skills" },
        { name: "Charlie", entityType: "skills" },
      ],
    };
    const skills = deriveDemonstratedSkills([claim("c1", ["f1"])], tags, 2);
    expect(skills.map((s) => s.name)).toEqual(["Alpha", "Bravo"]);
  });

  it("returns nothing when there are no claims or no skill tags", () => {
    expect(deriveDemonstratedSkills([], {})).toEqual([]);
    expect(
      deriveDemonstratedSkills([claim("c1", ["f1"])], {
        f1: [{ name: "A duty", entityType: "duties" }],
      })
    ).toEqual([]);
  });

  it("ignores a skills tag with a blank name (defensive)", () => {
    const tags: TagsByFile = {
      f1: [
        { name: "   ", entityType: "skills" },
        { name: "Facilitation", entityType: "skills" },
      ],
    };
    expect(deriveDemonstratedSkills([claim("c1", ["f1"])], tags)).toEqual([
      { name: "Facilitation", backingClaimCount: 1 },
    ]);
  });

  it("counts a fileless interview record's own tags, keyed by its record id (AC6)", () => {
    // No source file; the record's skills are keyed in the map by its id (= claim.id).
    const tags: TagsByFile = {
      "rec-1": [{ name: "Vision Formation", entityType: "skills" }],
    };
    expect(deriveDemonstratedSkills([claim("rec-1", [])], tags)).toEqual([
      { name: "Vision Formation", backingClaimCount: 1 },
    ]);
  });
});

describe("claimsForSkill", () => {
  const tags: TagsByFile = {
    f1: [{ name: "Stakeholder Management", entityType: "skills" }],
    f2: [{ name: "Stakeholder Management", entityType: "skills" }],
    f3: [{ name: "Accessibility", entityType: "skills" }],
  };
  const claims = [
    claim("c1", ["f1"]),
    claim("c2", ["f2"]),
    claim("c3", ["f3"]),
  ];

  it("returns the claims whose evidence demonstrates the skill (case-insensitive)", () => {
    const matched = claimsForSkill(claims, tags, "stakeholder management");
    expect(matched.map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("matches the derived backing count exactly, so a tag never filters to zero", () => {
    const skills = deriveDemonstratedSkills(claims, tags);
    for (const skill of skills) {
      expect(claimsForSkill(claims, tags, skill.name)).toHaveLength(
        skill.backingClaimCount
      );
    }
  });
});

describe("parseSkill", () => {
  const skills = [
    { name: "Stakeholder Management", backingClaimCount: 2 },
    { name: "Accessibility", backingClaimCount: 1 },
  ];

  it("returns the canonical name for a shown skill (case-insensitive)", () => {
    expect(parseSkill("stakeholder management", skills)).toBe(
      "Stakeholder Management"
    );
  });

  it("returns null for an undefined, empty, or unknown skill", () => {
    expect(parseSkill(undefined, skills)).toBeNull();
    expect(parseSkill("", skills)).toBeNull();
    expect(parseSkill("Nonexistent Skill", skills)).toBeNull();
  });
});
