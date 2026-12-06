// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import DashboardSummaryBand from "./DashboardSummaryBand";

// The band composes the client CareerSummary, which holds two Server Actions; mock the module so
// the server/supabase import chain stays out of jsdom. This test covers the band's own role —
// heading + composing the summary region — not the summary flow (that's CareerSummary.test.tsx).
vi.mock("@/lib/career-summary/actions", () => ({
  generateCareerSummaryAction: vi.fn(),
  saveCareerSummaryAction: vi.fn(),
}));

afterEach(() => cleanup());

describe("DashboardSummaryBand (region 1 — summary band)", () => {
  it("renders the band heading and the saved summary", () => {
    render(
      <DashboardSummaryBand savedSummary="My saved summary." hasEvidence />
    );
    expect(
      screen.getByRole("heading", { name: "Your career at a glance" })
    ).toBeTruthy();
    expect(screen.getByText("My saved summary.")).toBeTruthy();
  });

  it("composes the placeholder empty state when there is no summary or evidence (AC3)", () => {
    render(<DashboardSummaryBand savedSummary={null} hasEvidence={false} />);
    expect(
      screen.getByRole("heading", { name: "Your career at a glance" })
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Add your first record" })
    ).toBeTruthy();
  });
});
