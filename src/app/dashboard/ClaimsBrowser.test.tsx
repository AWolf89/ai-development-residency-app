// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  within,
} from "@testing-library/react";
import ClaimsBrowser from "./ClaimsBrowser";
import { CLAIMS_PREVIEW_LIMIT } from "@/lib/claims/preview";
import type { Claim } from "@/lib/claims/types";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams("skill=Facilitation"),
}));

beforeEach(() => replace.mockReset());
afterEach(() => cleanup());

function makeClaim(n: number): Claim {
  return {
    id: `record-${n}`,
    claimId: `claim-${n}`,
    title: `Claim ${n}`,
    decision: `Decided thing ${n}`,
    category: "delivery",
    isMetric: false,
    status: "evidence_linked",
    lifecycle: "supported",
    sourceFileIds: [`file-${n}`],
    sourceCount: 1,
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    history: [],
    usage: { requirementMatches: 0, fromInterview: false },
  };
}

function makeClaims(count: number): Claim[] {
  return Array.from({ length: count }, (_, i) => makeClaim(i + 1));
}

describe("ClaimsBrowser (ADR-0033 — navigate to record)", () => {
  it("renders each claim card as a link to its decision record (AC1)", () => {
    render(<ClaimsBrowser claims={makeClaims(2)} />);

    const link = screen.getByRole("link", {
      name: /Open the record for Claim 1/,
    });
    expect(link.getAttribute("href")).toBe(
      "/dashboard/decision-records/record-1"
    );
  });

  it("shows only a preview with a 'See all' control when claims exceed the limit (AC2)", () => {
    const claims = makeClaims(CLAIMS_PREVIEW_LIMIT + 3);
    render(<ClaimsBrowser claims={claims} />);

    // Only the preview slice of cards is linked initially.
    expect(screen.getAllByRole("link")).toHaveLength(CLAIMS_PREVIEW_LIMIT);
    // The hidden-count footer names the overflow.
    expect(screen.getByText(/\+ 3 more claims/)).toBeTruthy();

    const seeAll = screen.getByRole("button", {
      name: new RegExp(`See all ${claims.length} claims`),
    });
    fireEvent.click(seeAll);

    // Expanding reveals every claim card.
    expect(screen.getAllByRole("link")).toHaveLength(claims.length);
    expect(screen.getByRole("button", { name: /Show fewer/ })).toBeTruthy();
  });

  it("collapses back to the preview when 'Show fewer' is clicked", () => {
    const claims = makeClaims(CLAIMS_PREVIEW_LIMIT + 1);
    render(<ClaimsBrowser claims={claims} />);

    fireEvent.click(screen.getByRole("button", { name: /See all/ }));
    expect(screen.getAllByRole("link")).toHaveLength(claims.length);

    fireEvent.click(screen.getByRole("button", { name: /Show fewer/ }));
    expect(screen.getAllByRole("link")).toHaveLength(CLAIMS_PREVIEW_LIMIT);
  });

  it("shows no 'See all' control when claims fit within the limit (non-happy)", () => {
    render(<ClaimsBrowser claims={makeClaims(2)} />);

    expect(screen.queryByRole("button", { name: /See all/ })).toBeNull();
    expect(screen.queryByText(/more claim/)).toBeNull();
    // The live region reports the honest count.
    const status = screen.getByRole("status");
    expect(within(status).getByText(/Showing 2 of 2 claims/)).toBeTruthy();
  });
});

function makeSkillClaim(id: string, title: string): Claim {
  return {
    id,
    claimId: `claim-${id}`,
    title,
    decision: null,
    category: null,
    isMetric: false,
    status: "evidence_linked",
    lifecycle: "supported",
    sourceFileIds: [],
    sourceCount: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    history: [],
    usage: { requirementMatches: 0, fromInterview: false },
  };
}

const SKILL_CLAIMS = [
  makeSkillClaim("c1", "First claim"),
  makeSkillClaim("c2", "Second claim"),
];

describe("ClaimsBrowser skill filter (build order 47)", () => {
  it("announces the visible count in a live region (AC6)", () => {
    render(<ClaimsBrowser claims={SKILL_CLAIMS} activeSkill={null} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Showing 2 of 2 claims");
  });

  it("shows a clearable active-skill banner that drops the filter (AC4/AC5)", () => {
    const { container } = render(
      <ClaimsBrowser claims={SKILL_CLAIMS} activeSkill="Facilitation" />
    );

    expect(screen.getByText("Filtering by skill: Facilitation")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain(
      "Showing 2 of 2 claims for Facilitation"
    );

    const clear = container.querySelector(".MuiChip-deleteIcon");
    expect(clear).not.toBeNull();
    fireEvent.click(clear as Element);
    // Clearing drops ?skill= (here there are no other params to keep).
    expect(replace).toHaveBeenCalledWith("/dashboard", { scroll: false });
  });

  it("shows no banner when no skill is active", () => {
    render(<ClaimsBrowser claims={SKILL_CLAIMS} activeSkill={null} />);
    expect(screen.queryByText(/Filtering by skill/)).toBeNull();
  });
});

describe("ClaimsBrowser per-claim skill chips (build order 53)", () => {
  it("renders a toggle-button chip for each skill a claim proves (AC1/AC5)", () => {
    render(
      <ClaimsBrowser
        claims={makeClaims(1)}
        activeSkill={null}
        skillsByClaim={{ "record-1": ["Facilitation", "Mentoring"] }}
      />
    );

    const facilitation = screen.getByRole("button", {
      name: /Filter claims by Facilitation/,
    });
    const mentoring = screen.getByRole("button", {
      name: /Filter claims by Mentoring/,
    });
    // Keyboard-reachable toggle buttons, not pressed when no skill is active (AC5).
    expect(facilitation.getAttribute("aria-pressed")).toBe("false");
    expect(mentoring.getAttribute("aria-pressed")).toBe("false");
  });

  it("clicking a chip sets ?skill= via buildSkillUrl, combining with existing params (AC2)", () => {
    render(
      <ClaimsBrowser
        claims={makeClaims(1)}
        activeSkill={null}
        skillsByClaim={{ "record-1": ["Mentoring"] }}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Filter claims by Mentoring/ })
    );
    // The mocked searchParams carry skill=Facilitation; applying Mentoring replaces it.
    expect(replace).toHaveBeenCalledWith("/dashboard?skill=Mentoring", {
      scroll: false,
    });
  });

  it("clicking the active skill's chip clears the filter and marks it pressed (AC2/AC5)", () => {
    render(
      <ClaimsBrowser
        claims={makeClaims(1)}
        activeSkill="Facilitation"
        skillsByClaim={{ "record-1": ["Facilitation"] }}
      />
    );

    const chip = screen.getByRole("button", {
      name: /Filter claims by Facilitation \(filtering\)/,
    });
    expect(chip.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(chip);
    // Clearing drops ?skill= entirely (no other params to keep).
    expect(replace).toHaveBeenCalledWith("/dashboard", { scroll: false });
  });

  it("shows no chips for a claim with no skill-tagged files, and it still links to its record (AC3)", () => {
    render(
      <ClaimsBrowser
        claims={makeClaims(1)}
        activeSkill={null}
        skillsByClaim={{ "record-1": [] }}
      />
    );

    expect(
      screen.queryByRole("button", { name: /Filter claims by/ })
    ).toBeNull();
    const link = screen.getByRole("link", {
      name: /Open the record for Claim 1/,
    });
    expect(link.getAttribute("href")).toBe(
      "/dashboard/decision-records/record-1"
    );
  });

  it("keeps the chips outside the whole-card record link (AC4)", () => {
    render(
      <ClaimsBrowser
        claims={makeClaims(1)}
        activeSkill={null}
        skillsByClaim={{ "record-1": ["Facilitation"] }}
      />
    );

    const link = screen.getByRole("link", {
      name: /Open the record for Claim 1/,
    });
    const chip = screen.getByRole("button", {
      name: /Filter claims by Facilitation/,
    });
    // A chip nested inside the <a> would be invalid and unreachable — it must be adjacent.
    expect(link.contains(chip)).toBe(false);
  });
});
