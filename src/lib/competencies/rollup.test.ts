import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SKILL_COMPETENCY_ROLLUP, competencyForSkill } from "./rollup";
import { CLAIM_CATEGORIES } from "@/lib/claims/types";

describe("competencyForSkill", () => {
  it("maps a known skill to its reviewed competency", () => {
    expect(competencyForSkill("Stakeholder Management")).toBe("stakeholders");
    expect(competencyForSkill("Project Management")).toBe("delivery");
    expect(competencyForSkill("Vision Formation")).toBe("leadership");
    expect(competencyForSkill("Prototyping")).toBe("technical");
  });

  it("is case- and whitespace-insensitive (tags carry the display name)", () => {
    expect(competencyForSkill("  stakeholder management  ")).toBe(
      "stakeholders"
    );
    expect(competencyForSkill("API's")).toBe("technical");
  });

  it("returns null for a name that is not a framework skill", () => {
    expect(competencyForSkill("Underwater Basket Weaving")).toBeNull();
    expect(competencyForSkill("")).toBeNull();
  });
});

describe("SKILL_COMPETENCY_ROLLUP shape", () => {
  it("only maps to the four real competencies", () => {
    for (const value of Object.values(SKILL_COMPETENCY_ROLLUP)) {
      expect(CLAIM_CATEGORIES).toContain(value);
    }
  });

  it("keys are all normalized (lower-cased, trimmed) so lookups never miss", () => {
    for (const key of Object.keys(SKILL_COMPETENCY_ROLLUP)) {
      expect(key).toBe(key.trim().toLowerCase());
    }
  });
});

describe("rollup completeness (grounded reference data, AC5)", () => {
  // Read the real framework skills so a newly-added framework skill cannot silently fall through
  // to "Unfiled": the rollup must cover every published skill name.
  const skills = JSON.parse(
    readFileSync(
      resolve(
        process.cwd(),
        "data/reference/techfleet-spf/framework-data/skills.json"
      ),
      "utf-8"
    )
  ) as { "Skill Name": string }[];

  it("covers every framework skill", () => {
    const uncovered = skills
      .map((s) => s["Skill Name"])
      .filter((name) => competencyForSkill(name) === null);
    expect(uncovered).toEqual([]);
  });

  it("has no stale entries pointing at skills the framework no longer publishes", () => {
    const frameworkKeys = new Set(
      skills.map((s) => s["Skill Name"].trim().toLowerCase())
    );
    const stale = Object.keys(SKILL_COMPETENCY_ROLLUP).filter(
      (key) => !frameworkKeys.has(key)
    );
    expect(stale).toEqual([]);
  });
});
