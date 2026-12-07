// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import ClaimsBrowser from "./ClaimsBrowser";
import type { Claim } from "@/lib/claims/types";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams("skill=Facilitation"),
}));

beforeEach(() => replace.mockReset());
afterEach(() => cleanup());

function makeClaim(id: string, title: string): Claim {
  return {
    id,
    claimId: `claim-${id}`,
    title,
    decision: null,
    category: null,
    isMetric: false,
    status: "evidence_linked",
    lifecycle: "active",
    sourceFileIds: [],
    sourceCount: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    history: [],
    usage: { requirementMatches: 0, fromInterview: false },
  } as unknown as Claim;
}

const CLAIMS = [
  makeClaim("c1", "First claim"),
  makeClaim("c2", "Second claim"),
];

describe("ClaimsBrowser skill filter (build order 47)", () => {
  it("announces the visible count in a live region (AC6)", () => {
    render(<ClaimsBrowser claims={CLAIMS} activeSkill={null} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Showing 2 claims");
  });

  it("shows a clearable active-skill banner that drops the filter (AC4/AC5)", () => {
    const { container } = render(
      <ClaimsBrowser claims={CLAIMS} activeSkill="Facilitation" />
    );

    expect(screen.getByText("Filtering by skill: Facilitation")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain(
      "Showing 2 claims for Facilitation"
    );

    const clear = container.querySelector(".MuiChip-deleteIcon");
    expect(clear).not.toBeNull();
    fireEvent.click(clear as Element);
    // Clearing drops ?skill= (here there are no other params to keep).
    expect(replace).toHaveBeenCalledWith("/dashboard", { scroll: false });
  });

  it("shows no banner when no skill is active", () => {
    render(<ClaimsBrowser claims={CLAIMS} activeSkill={null} />);
    expect(screen.queryByText(/Filtering by skill/)).toBeNull();
  });
});
