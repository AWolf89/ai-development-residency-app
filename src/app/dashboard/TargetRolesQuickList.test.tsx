// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import TargetRolesQuickList from "./TargetRolesQuickList";
import type { TargetRoleQuickItem } from "@/lib/target-roles/quick-list";

afterEach(() => cleanup());

const ROLES: TargetRoleQuickItem[] = [
  {
    id: "r1",
    title: "UX Designer",
    href: "/dashboard/target-roles/r1",
    requirementCount: 12,
    sourceTags: [{ label: "Framework", tone: "green" }],
  },
  {
    id: "r2",
    title: "Product Manager",
    href: "/dashboard/target-roles/r2",
    requirementCount: 1,
    sourceTags: [],
  },
];

describe("TargetRolesQuickList (region 6 — build order 49)", () => {
  it("lists each role with its count and a link to its overview (AC1)", () => {
    render(<TargetRolesQuickList roles={ROLES} />);

    const designer = screen.getByRole("link", { name: "UX Designer" });
    expect(designer.getAttribute("href")).toBe("/dashboard/target-roles/r1");
    expect(screen.getByText("12 reqs")).toBeTruthy();
    // Singular requirement count reads "1 req".
    expect(screen.getByText("1 req")).toBeTruthy();
    expect(screen.getByText("Framework")).toBeTruthy();
  });

  it("offers an '+ Add role' affordance to the add-role flow (AC2)", () => {
    render(<TargetRolesQuickList roles={ROLES} />);
    const add = screen.getByRole("link", { name: /Add role/ });
    expect(add.getAttribute("href")).toBe("/dashboard/target-roles/new");
  });

  it("renders a semantic list of items (AC5)", () => {
    render(<TargetRolesQuickList roles={ROLES} />);
    const list = screen.getByRole("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  });

  it("shows an honest empty state with a next step when there are no roles (AC3)", () => {
    render(<TargetRolesQuickList roles={[]} />);
    expect(screen.getByText(/No target roles yet/)).toBeTruthy();
    const add = screen.getByRole("link", {
      name: /Add your first target role/,
    });
    expect(add.getAttribute("href")).toBe("/dashboard/target-roles/new");
    // No empty list / zero-count row in the empty state.
    expect(screen.queryByRole("list")).toBeNull();
  });
});
