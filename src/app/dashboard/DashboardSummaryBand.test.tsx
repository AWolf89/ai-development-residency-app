// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import DashboardSummaryBand from "./DashboardSummaryBand";

// The band composes the client CareerSummary, which holds two Server Actions; mock the module so
// the server/supabase import chain stays out of jsdom. This test covers the band's own role —
// heading + composing the summary and skills regions — not the flows themselves (those live in
// CareerSummary.test.tsx and TopSkills.test.tsx).
vi.mock("@/lib/career-summary/actions", () => ({
  generateCareerSummaryAction: vi.fn(),
  saveCareerSummaryAction: vi.fn(),
}));

// The band also composes TopSkills, a client region that reads the router; stub next/navigation.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(""),
}));

afterEach(() => cleanup());

describe("DashboardSummaryBand (region 1 — summary band)", () => {
  it("renders the band heading, the saved summary, and the skill tags", () => {
    render(
      <DashboardSummaryBand
        savedSummary="My saved summary."
        hasEvidence
        skills={[{ name: "Facilitation", backingClaimCount: 2 }]}
        activeSkill={null}
      />
    );
    expect(
      screen.getByRole("heading", { name: "Your career at a glance" })
    ).toBeTruthy();
    expect(screen.getByText("My saved summary.")).toBeTruthy();
    expect(screen.getByText("Top demonstrated skills")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Facilitation/ })).toBeTruthy();
  });

  it("composes the placeholder empty state when there is no summary or evidence (AC3)", () => {
    render(
      <DashboardSummaryBand
        savedSummary={null}
        hasEvidence={false}
        skills={[]}
        activeSkill={null}
      />
    );
    expect(
      screen.getByRole("heading", { name: "Your career at a glance" })
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Add your first record" })
    ).toBeTruthy();
    // No skills backed yet → ghost affordance, not a tag.
    expect(
      screen.getByRole("link", { name: "Add from evidence" })
    ).toBeTruthy();
  });
});
