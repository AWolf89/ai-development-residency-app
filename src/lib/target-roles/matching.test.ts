import { describe, it, expect } from "vitest";
import {
  matchFramework,
  matchOnet,
  pickOnetSearchTerm,
  type FrameworkItem,
  type ReferenceCandidate,
} from "./matching";

const items: FrameworkItem[] = [
  { id: "sql", name: "SQL" },
  { id: "pm", name: "Project Management" },
  { id: "dv", name: "Data Visualization" },
  { id: "noise", name: "and the of" }, // all stopwords/short -> never matches
];

describe("matchFramework", () => {
  it("matches a single-word item fully contained in the requirement (AC5)", () => {
    const result = matchFramework(
      "5+ years of experience with SQL databases",
      items
    );
    expect(result).toEqual({ id: "sql", name: "SQL" });
  });

  it("matches a multi-word item when all its words are present", () => {
    const result = matchFramework("Agile project management experience", items);
    expect(result).toEqual({ id: "pm", name: "Project Management" });
  });

  it("returns null when coverage is below the threshold", () => {
    // Only 'communication' would overlap a 2-word item -> 0.5 < 0.6.
    const result = matchFramework("strong communication", [
      { id: "sc", name: "Stakeholder Communication" },
    ]);
    expect(result).toBeNull();
  });

  it("returns null when the requirement has no usable tokens", () => {
    expect(matchFramework("a, of; to", items)).toBeNull();
  });

  it("returns null when there are no items", () => {
    expect(matchFramework("SQL experience", [])).toBeNull();
  });

  it("skips items whose name has no usable tokens", () => {
    // 'noise' item is present but unusable; a real match still wins.
    const result = matchFramework("data visualization dashboards", items);
    expect(result).toEqual({ id: "dv", name: "Data Visualization" });
  });
});

describe("matchOnet", () => {
  it("accepts a genuine match whose name is fully covered by the requirement (card #20, BDD-b)", () => {
    const candidates: ReferenceCandidate[] = [
      { id: "o1", name: "Critical Thinking" },
      { id: "o2", name: "Communications and Media" },
    ];
    expect(
      matchOnet("Critical thinking and structured problem solving", candidates)
    ).toEqual({ id: "o1", name: "Critical Thinking" });
  });

  it("rejects a bare substring coincidence — the old false-positive (card #20)", () => {
    // "communication" is a substring of "Communications and Media", but the name's
    // own tokens ("communications", "media") are not covered -> not a real match.
    expect(
      matchOnet("Excellent written and verbal communication skills", [
        { id: "cm", name: "Communications and Media" },
      ])
    ).toBeNull();
  });

  it("rejects an overlap below the coverage threshold", () => {
    // Only 'leadership' overlaps a 3-word name -> 1/3 < 0.6.
    expect(
      matchOnet("Strong leadership under pressure", [
        { id: "tl", name: "Team Leadership and Coaching" },
      ])
    ).toBeNull();
  });

  it("returns null when there are no candidates", () => {
    expect(matchOnet("SQL and data modelling experience", [])).toBeNull();
  });

  it("returns null when the requirement has no usable tokens", () => {
    expect(
      matchOnet("a of to", [{ id: "o1", name: "Programming" }])
    ).toBeNull();
  });

  it("picks the best-covered candidate when several match", () => {
    const candidates: ReferenceCandidate[] = [
      { id: "weak", name: "Database Administration Systems" },
      { id: "strong", name: "Database Design" },
    ];
    expect(matchOnet("Relational database design", candidates)).toEqual({
      id: "strong",
      name: "Database Design",
    });
  });
});

describe("pickOnetSearchTerm", () => {
  it("returns the longest usable token", () => {
    // Longest token is first, so the reduce keeps it past shorter later tokens.
    expect(pickOnetSearchTerm("PostgreSQL migration tasks")).toBe("postgresql");
    // Longest token is last.
    expect(pickOnetSearchTerm("5+ years with PostgreSQL")).toBe("postgresql");
  });

  it("returns null when there is no usable token", () => {
    expect(pickOnetSearchTerm("a of to")).toBeNull();
  });
});
