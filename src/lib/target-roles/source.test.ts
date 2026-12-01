import { describe, it, expect } from "vitest";
import { resolveSource, resolveRequirementSource } from "./source";
import type { FrameworkItem, ReferenceCandidate } from "./matching";

describe("resolveSource", () => {
  it("prefers a framework match (AC5/AC8)", () => {
    expect(
      resolveSource({ frameworkMatch: { id: "f1" }, onetMatch: { id: "o1" } })
    ).toEqual({ source: "framework", referenceItemId: "f1" });
  });

  it("falls back to O*NET when there is no framework match (AC6)", () => {
    expect(
      resolveSource({ frameworkMatch: null, onetMatch: { id: "o1" } })
    ).toEqual({ source: "onet", referenceItemId: "o1" });
  });

  it("keeps the pasted requirement when neither matches (AC7)", () => {
    expect(resolveSource({ frameworkMatch: null, onetMatch: null })).toEqual({
      source: "job_description",
      referenceItemId: null,
    });
  });
});

describe("resolveRequirementSource (card #20)", () => {
  // A realistic Framework set and an O*NET candidate pool whose names merely
  // *substring*-overlap common requirement words — exactly the rows the old
  // single-token substring search would have returned and mislabelled.
  const frameworkItems: FrameworkItem[] = [
    { id: "f-comm", name: "Stakeholder Communication" },
    { id: "f-design", name: "Service Design" },
    { id: "f-sql", name: "SQL" },
  ];
  const onetCandidates: ReferenceCandidate[] = [
    { id: "o-media", name: "Communications and Media" },
    { id: "o-admin", name: "Database Administration" },
    { id: "o-eng", name: "Engineering and Technology" },
  ];

  it("labels every pasted-JD requirement 'job_description' when none genuinely matches (BDD-a)", () => {
    // Verbatim-from-JD lines like the audit's evidence — none is a real match.
    const pastedRequirements = [
      "Design distributed backend services in Go",
      "5+ years backend development experience",
      "Excellent written and verbal communication",
      "Comfortable owning features end to end",
      "Experience mentoring junior engineers",
      "Strong problem-solving ability",
    ];

    for (const requirement of pastedRequirements) {
      const resolved = resolveRequirementSource({
        requirement,
        frameworkItems,
        onetCandidates,
      });
      expect(resolved).toEqual({
        source: "job_description",
        referenceItemId: null,
      });
    }
  });

  it("upgrades to O*NET only on a genuine match and records it (BDD-b)", () => {
    const resolved = resolveRequirementSource({
      requirement: "Database design for a new analytics platform",
      frameworkItems,
      onetCandidates: [
        ...onetCandidates,
        { id: "o-dbdesign", name: "Database Design" },
      ],
    });
    expect(resolved).toEqual({ source: "onet", referenceItemId: "o-dbdesign" });
  });

  it("prefers a genuine Framework match over O*NET and records the framework id", () => {
    const resolved = resolveRequirementSource({
      requirement: "Agile service design and discovery workshops",
      frameworkItems,
      onetCandidates: [{ id: "o-dbdesign", name: "Database Design" }],
    });
    expect(resolved).toEqual({
      source: "framework",
      referenceItemId: "f-design",
    });
  });

  it("never consults O*NET candidates once the framework matches", () => {
    const resolved = resolveRequirementSource({
      requirement: "Advanced SQL query optimisation",
      frameworkItems,
      // Even a would-be genuine O*NET match is ignored under a framework hit.
      onetCandidates: [{ id: "o-sql", name: "SQL" }],
    });
    expect(resolved).toEqual({ source: "framework", referenceItemId: "f-sql" });
  });
});
