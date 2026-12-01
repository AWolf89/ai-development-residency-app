import { describe, it, expect } from "vitest";
import { normalizeProjectName, findMatchingProjectId } from "./match";

describe("normalizeProjectName", () => {
  it("trims, collapses internal whitespace, and lowercases", () => {
    expect(normalizeProjectName("  Acme   Redesign ")).toBe("acme redesign");
  });

  it("treats differently-cased/spaced names as equal", () => {
    expect(normalizeProjectName("Career Evidence Agent")).toBe(
      normalizeProjectName("career  evidence agent")
    );
  });
});

describe("findMatchingProjectId", () => {
  const projects = [
    { id: "p1", name: "Career Evidence Agent" },
    { id: "p2", name: "Acme Redesign" },
  ];

  it("matches ignoring case and extra whitespace", () => {
    expect(findMatchingProjectId("career evidence agent", projects)).toBe("p1");
    expect(findMatchingProjectId("  Acme   Redesign ", projects)).toBe("p2");
  });

  it("returns null when nothing matches", () => {
    expect(findMatchingProjectId("Totally New Project", projects)).toBeNull();
  });

  it("never matches on a blank name", () => {
    expect(findMatchingProjectId("   ", projects)).toBeNull();
    expect(findMatchingProjectId("", projects)).toBeNull();
  });

  it("returns the first match when names collide (newest-first wins)", () => {
    const dupes = [
      { id: "new", name: "Redesign" },
      { id: "old", name: "redesign" },
    ];
    expect(findMatchingProjectId("REDESIGN", dupes)).toBe("new");
  });
});
