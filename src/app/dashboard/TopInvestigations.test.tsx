// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import TopInvestigations, {
  TOP_INVESTIGATIONS_LIMIT,
} from "./TopInvestigations";
import type { InvestigationItem } from "@/lib/investigations/types";

afterEach(() => cleanup());

function makeItem(n: number): InvestigationItem {
  return {
    id: `unsupported_claim:${n}`,
    kind: "unsupported_claim",
    title: `Claim ${n} has no evidence`,
    detail: "Add a file or investigate so this claim can be defended.",
    subjectLabel: `Record ${n}`,
    action: { label: "Open record", href: `/dashboard/decision-records/${n}` },
    priority: 30,
  };
}

describe("TopInvestigations (region 5 — card 2 shell)", () => {
  it("shows an empty state when nothing is outstanding (AC3)", () => {
    render(<TopInvestigations items={[]} />);
    expect(screen.getByText(/Nothing to investigate right now/)).toBeTruthy();
    // No "view all" link when the queue is empty.
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows only the top items and links to the full queue (AC4)", () => {
    const items = [1, 2, 3, 4, 5].map(makeItem);
    render(<TopInvestigations items={items} />);

    // Only the first TOP_INVESTIGATIONS_LIMIT items render.
    expect(screen.getAllByRole("heading")).toHaveLength(
      TOP_INVESTIGATIONS_LIMIT
    );
    expect(screen.queryByText("Claim 4 has no evidence")).toBeNull();

    const viewAll = screen.getByRole("link", {
      name: /Open investigation queue \(5\)/,
    });
    expect(viewAll.getAttribute("href")).toBe("/dashboard/investigations");
  });

  it("links to the queue without a count when all items are shown", () => {
    const items = [1, 2].map(makeItem);
    render(<TopInvestigations items={items} />);

    const link = screen.getByRole("link", {
      name: /Open investigation queue →/,
    });
    expect(link.getAttribute("href")).toBe("/dashboard/investigations");
  });

  it("shows each item's priority as a text-bearing badge (AC3)", () => {
    // priority 30 bands as High; 50 bands as Med.
    const high = { ...makeItem(1), priority: 30 };
    const med = { ...makeItem(2), priority: 50 };
    render(<TopInvestigations items={[high, med]} />);

    expect(screen.getByText("High priority")).toBeTruthy();
    expect(screen.getByText("Med priority")).toBeTruthy();
  });
});
