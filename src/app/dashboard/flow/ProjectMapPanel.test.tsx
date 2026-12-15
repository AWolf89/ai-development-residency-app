// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import type { ProjectMap } from "@/lib/flow/project-map";
import type { InvestigationItem } from "@/lib/investigations/types";
import ProjectMapPanel from "./ProjectMapPanel";

/**
 * Card 62 (AC1/AC3): the terminal project map renders the project's Gap Check (four categories) and the
 * project-scoped Investigation Queue, with honest empty/thin states. Display-only, so the pure scoping
 * is tested in project-map.test.ts; here we assert the panel shows what it is given.
 */

const queueItem = (
  over: Partial<InvestigationItem> = {}
): InvestigationItem => ({
  id: "unreviewed_file:f1",
  kind: "unreviewed_file",
  title: "A file hasn’t been reviewed",
  detail: "Analyse this upload so its evidence can be used.",
  subjectLabel: "Spec.pdf",
  action: { label: "Open file", href: "/dashboard/files/f1" },
  priority: 60,
  ...over,
});

const gap: NonNullable<ProjectMap["gap"]> = {
  roleId: "role-1",
  roleTitle: "Staff Engineer, Acme",
  requirementCount: 2,
  assessedCount: 2,
  summary: {
    demonstrated: 1,
    partiallyDemonstrated: 0,
    unverified: 1,
    development: 0,
    assessed: 2,
  },
  rows: [
    {
      requirementId: "req-1",
      requirementText: "Ship a feature end to end",
      verdict: "met",
      citations: [{ ref_id: "x", title: "Launch doc" } as never],
      rationale: "",
    },
    {
      requirementId: "req-2",
      requirementText: "Lead an incident response",
      verdict: "unknown",
      citations: [],
      rationale: "",
    },
  ],
};

afterEach(() => cleanup());

describe("ProjectMapPanel (card 62)", () => {
  it("renders the gap check verdicts and the investigation items (AC1)", () => {
    const map: ProjectMap = { gap, queue: [queueItem()] };
    render(<ProjectMapPanel map={map} projectId="p1" projectName="Launch" />);

    // Gap check half: the role, its requirement rows and verdict chips.
    expect(screen.getByText(/Staff Engineer, Acme/)).toBeTruthy();
    expect(screen.getByText("Ship a feature end to end")).toBeTruthy();
    expect(screen.getByText("Lead an incident response")).toBeTruthy();
    // "Demonstrated" appears as both a summary tile and the row's verdict chip.
    expect(screen.getAllByText("Demonstrated").length).toBeGreaterThan(0);
    expect(screen.getByText("Unverified")).toBeTruthy();
    expect(screen.getByText(/2 of 2 requirements checked/)).toBeTruthy();

    // Investigation half: the project's queue item.
    expect(screen.getByText("A file hasn’t been reviewed")).toBeTruthy();
    expect(screen.getByText(/1 item for this project/)).toBeTruthy();
  });

  it("shows the honest empty state when nothing is outstanding", () => {
    const map: ProjectMap = { gap, queue: [] };
    render(<ProjectMapPanel map={map} projectId="p1" projectName="Launch" />);

    expect(screen.getByText(/Nothing to investigate right now/i)).toBeTruthy();
    expect(screen.getByText(/0 items for this project/)).toBeTruthy();
  });

  it("a thin project honestly shows unverified items, not a false all-clear", () => {
    const thin: ProjectMap = {
      gap: {
        ...gap,
        assessedCount: 2,
        summary: {
          demonstrated: 0,
          partiallyDemonstrated: 0,
          unverified: 2,
          development: 0,
          assessed: 2,
        },
        rows: gap.rows.map((r) => ({ ...r, verdict: "unknown" as const })),
      },
      queue: [queueItem()],
    };
    render(<ProjectMapPanel map={thin} projectId="p1" projectName="Launch" />);

    // The unverified tile shows the count; no demonstrated items are implied.
    const unverifiedTile = screen
      .getByText(/Unverified — worth investigating/)
      .closest("div");
    expect(
      unverifiedTile && within(unverifiedTile).getByText("2")
    ).toBeTruthy();
  });

  it("nudges the user to add a target role when there is none", () => {
    const map: ProjectMap = { gap: null, queue: [] };
    render(<ProjectMapPanel map={map} projectId="p1" projectName="Launch" />);

    expect(
      screen.getByRole("link", { name: /add a target role/i })
    ).toBeTruthy();
    // With no role there is no "open the full gap check" CTA.
    expect(screen.queryByRole("link", { name: /full gap check/i })).toBeNull();
  });
});
