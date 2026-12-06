// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import DashboardSummaryBand from "./DashboardSummaryBand";

afterEach(() => cleanup());

describe("DashboardSummaryBand (region 1 — card 2 shell)", () => {
  it("renders the band heading and the summary line when there are claims", () => {
    render(
      <DashboardSummaryBand
        summaryLine="3 claims · 2 well-supported"
        hasClaims
      />
    );

    expect(
      screen.getByRole("heading", { name: "Your career at a glance" })
    ).toBeTruthy();
    expect(screen.getByText("3 claims · 2 well-supported")).toBeTruthy();
  });

  it("shows an empty state with a next step when there are no claims (AC3)", () => {
    render(
      <DashboardSummaryBand summaryLine="No claims yet" hasClaims={false} />
    );

    // The summary line is suppressed in favour of the empty-state guidance.
    expect(screen.queryByText("No claims yet")).toBeNull();
    expect(screen.getByText(/Your profile is empty/)).toBeTruthy();

    const cta = screen.getByRole("link", { name: "Add your first record" });
    expect(cta.getAttribute("href")).toBe("/dashboard/decision-records/new");
  });
});
