import { describe, it, expect } from "vitest";
import {
  statusDisplay,
  categoryLabel,
  summarize,
  summaryLine,
  buildFacetTabs,
  parseFacet,
  filterClaims,
  usageLine,
  type CompetenciesByClaim,
} from "./presentation";
import type { Claim } from "./types";

function claim(overrides: Partial<Claim> = {}): Claim {
  return {
    id: "c1",
    claimId: "claim-1",
    title: "A claim",
    decision: null,
    category: "delivery",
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

describe("statusDisplay", () => {
  it("maps each status to its chip label + tone", () => {
    expect(statusDisplay("evidence_linked")).toEqual({
      label: "Evidence-linked",
      tone: "green",
    });
    expect(statusDisplay("recollection")).toEqual({
      label: "Your recollection",
      tone: "blue",
    });
    expect(statusDisplay("self_reported_metric")).toEqual({
      label: "Self-reported metric",
      tone: "orange",
    });
  });
});

describe("categoryLabel", () => {
  it("title-cases the facet", () => {
    expect(categoryLabel("stakeholders")).toBe("Stakeholders");
  });
});

describe("summarize / summaryLine", () => {
  it("counts claims, dedupes sources across claims, and takes the latest update", () => {
    const summary = summarize([
      claim({ sourceFileIds: ["f1", "f2"], updatedAt: "2026-11-05T00:00:00Z" }),
      claim({ sourceFileIds: ["f2", "f3"], updatedAt: "2026-11-09T00:00:00Z" }),
    ]);
    expect(summary.claimCount).toBe(2);
    expect(summary.sourceCount).toBe(3); // f1,f2,f3
    expect(summary.lastUpdated).toBe("2026-11-09T00:00:00Z");
  });

  it("handles zero claims", () => {
    const summary = summarize([]);
    expect(summary).toEqual({
      claimCount: 0,
      sourceCount: 0,
      lastUpdated: null,
    });
    expect(summaryLine(summary)).toBe("0 claims · 0 sources");
  });

  it("uses singular nouns for one", () => {
    const line = summaryLine({
      claimCount: 1,
      sourceCount: 1,
      lastUpdated: null,
    });
    expect(line).toBe("1 claim · 1 source");
  });

  it("appends the last-updated date when present", () => {
    const line = summaryLine({
      claimCount: 2,
      sourceCount: 0,
      lastUpdated: "2026-11-17T00:00:00Z",
    });
    expect(line).toContain("last updated");
  });
});

describe("buildFacetTabs", () => {
  it("shows All, the four facets, then Unfiled; a claim counts toward every derived competency", () => {
    const claims = [
      claim({ id: "a" }),
      claim({ id: "b" }),
      claim({ id: "c" }),
      claim({ id: "d" }), // no derived competency → Unfiled
    ];
    const competenciesByClaim: CompetenciesByClaim = {
      a: ["leadership", "delivery"], // multi-valued: counts toward both (ADR-0037)
      b: ["delivery"],
      c: ["leadership"],
      d: [],
    };
    const tabs = buildFacetTabs(claims, competenciesByClaim);
    expect(tabs.map((t) => t.key)).toEqual([
      "all",
      "leadership",
      "delivery",
      "stakeholders",
      "technical",
      "unfiled",
    ]);
    const byKey = Object.fromEntries(tabs.map((t) => [t.key, t.count]));
    expect(byKey.all).toBe(4);
    expect(byKey.leadership).toBe(2); // a + c
    expect(byKey.delivery).toBe(2); // a + b
    expect(byKey.technical).toBe(0);
    expect(byKey.unfiled).toBe(1); // d
  });

  it("counts do NOT partition the total — multi-membership means sum ≥ total (ADR-0037)", () => {
    const claims = [claim({ id: "a" }), claim({ id: "b" })];
    const tabs = buildFacetTabs(claims, {
      a: ["leadership", "delivery", "technical"],
      b: ["stakeholders"],
    });
    const byKey = Object.fromEntries(tabs.map((t) => [t.key, t.count]));
    const summed =
      byKey.leadership + byKey.delivery + byKey.stakeholders + byKey.technical;
    expect(byKey.all).toBe(2);
    expect(summed).toBe(4); // strictly greater than the 2 total — the honest picture
    expect(tabs.map((t) => t.key)).not.toContain("unfiled");
  });

  it("puts claims whose evidence rolls up to no competency under Unfiled (no skill tags yet)", () => {
    const claims = Array.from({ length: 19 }, (_, i) => claim({ id: `c${i}` }));
    const byKey = Object.fromEntries(
      buildFacetTabs(claims, {}).map((t) => [t.key, t.count])
    );
    expect(byKey.all).toBe(19);
    expect(byKey.unfiled).toBe(19);
    expect(
      byKey.leadership + byKey.delivery + byKey.stakeholders + byKey.technical
    ).toBe(0);
  });

  it("hides the Unfiled tab when every claim has a derived competency", () => {
    const claims = [claim({ id: "a" }), claim({ id: "b" })];
    const tabs = buildFacetTabs(claims, {
      a: ["delivery"],
      b: ["leadership"],
    });
    expect(tabs.map((t) => t.key)).not.toContain("unfiled");
  });
});

describe("parseFacet", () => {
  it("accepts a known facet, all, and unfiled", () => {
    expect(parseFacet("delivery")).toBe("delivery");
    expect(parseFacet("all")).toBe("all");
    expect(parseFacet("unfiled")).toBe("unfiled");
  });
  it("defaults unknown or undefined to all", () => {
    expect(parseFacet("nope")).toBe("all");
    expect(parseFacet(undefined)).toBe("all");
  });
});

describe("filterClaims", () => {
  const claims = [claim({ id: "a" }), claim({ id: "b" }), claim({ id: "c" })];
  const competenciesByClaim: CompetenciesByClaim = {
    a: ["delivery", "technical"], // appears under both facets (multi-valued)
    b: ["leadership"],
    c: [], // no derived competency → Unfiled
  };
  it("returns everything for all", () => {
    expect(
      filterClaims(claims, "all", competenciesByClaim).map((c) => c.id)
    ).toEqual(["a", "b", "c"]);
  });
  it("returns every claim that demonstrates a competency (a claim can match several)", () => {
    expect(
      filterClaims(claims, "delivery", competenciesByClaim).map((c) => c.id)
    ).toEqual(["a"]);
    expect(
      filterClaims(claims, "technical", competenciesByClaim).map((c) => c.id)
    ).toEqual(["a"]); // same claim shows under a second facet
  });
  it("returns the no-competency claims for unfiled", () => {
    expect(
      filterClaims(claims, "unfiled", competenciesByClaim).map((c) => c.id)
    ).toEqual(["c"]);
  });
});

describe("usageLine", () => {
  it("lists interview and gap-check usage", () => {
    expect(
      usageLine(
        claim({ usage: { requirementMatches: 2, fromInterview: true } })
      )
    ).toBe("Used in: 1 interview, 2 gap-check matches");
  });
  it("uses singular for one match", () => {
    expect(
      usageLine(
        claim({ usage: { requirementMatches: 1, fromInterview: false } })
      )
    ).toBe("Used in: 1 gap-check match");
  });
  it("is null when unused", () => {
    expect(usageLine(claim())).toBeNull();
  });
});
