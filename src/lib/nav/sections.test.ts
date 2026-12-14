import { describe, it, expect } from "vitest";
import { NAV_SECTIONS, resolveActiveSection } from "./sections";

describe("NAV_SECTIONS — two-section IA (ADR-0036, amends ADR-0032 nav count)", () => {
  it("has exactly two primary sections, in order", () => {
    // ADR-0036: "Guided Flow" leaves the sidebar — evidence-building is now an action
    // on a file or project, not a nav destination. The nav holds nouns only.
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual([
      "Career Profile",
      "Evidence Library",
    ]);
  });

  it("renders no 'Guided Flow' item (ADR-0036, AC1)", () => {
    // The flow is launched from a file/project; the /dashboard/flow route stays as the
    // surface the action opens, but it is no longer a top-level nav item.
    expect(NAV_SECTIONS.map((s) => s.label)).not.toContain("Guided Flow");
  });

  it("does not expose Investigations as a sidebar section (ADR-0032)", () => {
    // Investigations left the nav but stays reachable from the evidence-health
    // "Outstanding investigations" KPI, which deep-links to /dashboard/investigations.
    expect(NAV_SECTIONS.map((s) => s.label)).not.toContain("Investigations");
  });

  it("every section's primary href is one of the routes it owns", () => {
    for (const section of NAV_SECTIONS) {
      expect(section.owns).toContain(section.href);
    }
  });
});

describe("resolveActiveSection — primary destinations", () => {
  const cases: Array<[string, string]> = [
    ["/dashboard/projects", "Evidence Library"],
    ["/dashboard", "Career Profile"],
  ];
  it.each(cases)("%s highlights %s", (path, label) => {
    expect(resolveActiveSection(path)?.label).toBe(label);
  });
});

describe("resolveActiveSection — sub-routes resolve to their owning section", () => {
  const cases: Array<[string, string]> = [
    // The flow route is no longer owned by a dedicated section (ADR-0036). It is not
    // orphaned: Career Profile owns the bare /dashboard prefix, so the flow surface and
    // its interview step fall back to a valid active section rather than null (AC3/AC4).
    ["/dashboard/flow", "Career Profile"],
    ["/dashboard/flow/anything", "Career Profile"],
    ["/dashboard/interview", "Career Profile"],
    // Evidence Library owns projects, claims, learning moments, sources, records
    ["/dashboard/projects/abc-123", "Evidence Library"],
    ["/dashboard/claims", "Evidence Library"],
    ["/dashboard/learning-moments", "Evidence Library"],
    ["/dashboard/files/42", "Evidence Library"],
    ["/dashboard/decision-records/new", "Evidence Library"],
    // Career Profile owns the profile home, target roles and the gap check
    ["/dashboard/target-roles/9", "Career Profile"],
    ["/dashboard/gap-check", "Career Profile"],
    ["/dashboard/about", "Career Profile"],
    // Investigations is no longer a sidebar section (ADR-0032); its route is not orphaned —
    // Career Profile owns the bare /dashboard prefix, so /dashboard/investigations still
    // resolves to a valid active section rather than null.
    ["/dashboard/investigations", "Career Profile"],
  ];
  it.each(cases)("%s highlights %s", (path, label) => {
    expect(resolveActiveSection(path)?.label).toBe(label);
  });
});

describe("resolveActiveSection — longest-prefix wins over the broad /dashboard", () => {
  it("does not let Career Profile's /dashboard swallow a deeper section's route", () => {
    expect(resolveActiveSection("/dashboard/projects")?.label).toBe(
      "Evidence Library"
    );
    expect(resolveActiveSection("/dashboard/claims")?.label).toBe(
      "Evidence Library"
    );
  });

  it("matches a prefix only on a segment boundary, not a shared string prefix", () => {
    // "/dashboard-xyz" must not match the "/dashboard" prefix.
    expect(resolveActiveSection("/dashboard-xyz")).toBeNull();
  });
});

describe("resolveActiveSection — paths outside the dashboard", () => {
  it.each(["/login", "/signup", "/"])("%s has no active section", (path) => {
    expect(resolveActiveSection(path)).toBeNull();
  });
});

describe("resolveActiveSection — unknown dashboard pages fall back to Career Profile", () => {
  it("highlights Career Profile for a /dashboard page no longer prefix owns", () => {
    // Career Profile owns the bare "/dashboard", so it is the fallback for any
    // dashboard route a more specific section has not claimed (as the old nav fell
    // back to "My profile").
    expect(resolveActiveSection("/dashboard/unknown-feature")?.label).toBe(
      "Career Profile"
    );
  });
});
