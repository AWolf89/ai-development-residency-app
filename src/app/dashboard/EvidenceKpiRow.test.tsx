// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import EvidenceKpiRow from "./EvidenceKpiRow";
import { buildHealth } from "@/lib/evidence-health/build";
import { EMPTY_HEALTH_INPUTS } from "@/lib/evidence-health/types";

afterEach(() => cleanup());

describe("EvidenceKpiRow (region 2 — card 2 shell)", () => {
  it("renders all four fixed indicators with their counts", () => {
    const health = buildHealth({
      ...EMPTY_HEALTH_INPUTS,
      claimLifecycles: ["supported", "user_confirmed", "draft"],
      investigationCount: 5,
      projectsNeedingEvidence: 2,
    });

    render(<EvidenceKpiRow indicators={health.indicators} />);

    expect(
      screen.getByRole("heading", { name: "Well-supported claims" })
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Claims needing verification" })
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Outstanding investigations" })
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Projects needing evidence" })
    ).toBeTruthy();
    expect(screen.getByText("5")).toBeTruthy(); // investigation count
  });

  it("deep-links the Outstanding investigations KPI to the investigations route (AC4)", () => {
    const health = buildHealth({
      ...EMPTY_HEALTH_INPUTS,
      investigationCount: 3,
    });

    render(<EvidenceKpiRow indicators={health.indicators} />);

    const link = screen.getByRole("link", { name: /Open queue/ });
    expect(link.getAttribute("href")).toBe("/dashboard/investigations");
  });

  it("renders zeros for an empty profile without crashing (AC3)", () => {
    const health = buildHealth(EMPTY_HEALTH_INPUTS);
    render(<EvidenceKpiRow indicators={health.indicators} />);
    // All four tiles present; every count is 0.
    expect(screen.getAllByText("0")).toHaveLength(4);
  });
});
