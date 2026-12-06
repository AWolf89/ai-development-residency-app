import { describe, it, expect } from "vitest";
import { buildSkillUrl } from "./skill-filter-url";

describe("buildSkillUrl", () => {
  it("sets the skill param", () => {
    expect(buildSkillUrl("/dashboard", "", "Facilitation")).toBe(
      "/dashboard?skill=Facilitation"
    );
  });

  it("clears the skill param when the skill is null or blank", () => {
    expect(buildSkillUrl("/dashboard", "skill=Facilitation", null)).toBe(
      "/dashboard"
    );
    expect(buildSkillUrl("/dashboard", "skill=Facilitation", "  ")).toBe(
      "/dashboard"
    );
  });

  it("replaces an existing skill while preserving other params", () => {
    const url = buildSkillUrl(
      "/dashboard",
      "facet=delivery&skill=Old",
      "New Skill"
    );
    // Order-independent assertion on the resulting query.
    const params = new URLSearchParams(url.split("?")[1]);
    expect(params.get("facet")).toBe("delivery");
    expect(params.get("skill")).toBe("New Skill");
  });

  it("keeps other params when clearing the skill", () => {
    expect(buildSkillUrl("/dashboard", "facet=delivery", null)).toBe(
      "/dashboard?facet=delivery"
    );
  });
});
