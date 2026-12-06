// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import TopSkills from "./TopSkills";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams("facet=delivery"),
}));

beforeEach(() => replace.mockReset());
afterEach(() => cleanup());

const SKILLS = [
  { name: "Stakeholder Management", backingClaimCount: 3 },
  { name: "Facilitation", backingClaimCount: 1 },
];

describe("TopSkills (build order 47)", () => {
  it("renders skills as toggle buttons and filters on click, preserving other params (AC1/AC2)", () => {
    render(<TopSkills skills={SKILLS} activeSkill={null} />);

    const tag = screen.getByRole("button", { name: /Stakeholder Management/ });
    expect(tag.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(tag);
    expect(replace).toHaveBeenCalledWith(
      "/dashboard?facet=delivery&skill=Stakeholder+Management",
      { scroll: false }
    );
  });

  it("marks the active skill pressed and clears it when clicked again (AC5)", () => {
    render(<TopSkills skills={SKILLS} activeSkill="Stakeholder Management" />);

    const active = screen.getByRole("button", {
      name: /Stakeholder Management.*filtering/i,
    });
    expect(active.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(active);
    // Clearing drops ?skill= but keeps the competency facet.
    expect(replace).toHaveBeenCalledWith("/dashboard?facet=delivery", {
      scroll: false,
    });
  });

  it("shows a ghost affordance and no tags when nothing is backed yet (AC3)", () => {
    render(<TopSkills skills={[]} activeSkill={null} />);

    expect(
      screen.getByRole("link", { name: "Add from evidence" })
    ).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
