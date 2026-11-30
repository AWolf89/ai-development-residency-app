import { describe, it, expect } from "vitest";
import {
  requirementSourceTag,
  summarizeRequirementSources,
} from "./presentation";

describe("requirementSourceTag", () => {
  it("maps each known source to its label and tone", () => {
    expect(requirementSourceTag("framework")).toEqual({
      label: "Framework",
      tone: "green",
    });
    expect(requirementSourceTag("onet")).toEqual({
      label: "O*NET",
      tone: "blue",
    });
    expect(requirementSourceTag("job_description")).toEqual({
      label: "Job description",
      tone: "gray",
    });
  });

  it("returns null for an unknown or absent source", () => {
    expect(requirementSourceTag(null)).toBeNull();
    expect(requirementSourceTag(undefined)).toBeNull();
    expect(requirementSourceTag("mystery")).toBeNull();
  });
});

describe("summarizeRequirementSources", () => {
  it("returns distinct badges in a fixed order (framework, onet, job_description)", () => {
    const tags = summarizeRequirementSources([
      { source: "job_description" },
      { source: "framework" },
      { source: "onet" },
      { source: "framework" },
    ]);
    expect(tags.map((t) => t.label)).toEqual([
      "Framework",
      "O*NET",
      "Job description",
    ]);
  });

  it("ignores null sources and returns [] when there are none", () => {
    expect(summarizeRequirementSources([{ source: null }])).toEqual([]);
    expect(summarizeRequirementSources([])).toEqual([]);
  });
});
