// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import RoleCoverageList from "./RoleCoverageList";
import type { RoleCoverage } from "@/lib/evidence-health/types";

afterEach(() => cleanup());

const assessedRole: RoleCoverage = {
  roleId: "role-1",
  title: "Product Manager",
  supported: 3,
  total: 6,
  assessed: 6,
  href: "/dashboard/gap-check?role=role-1",
};

const unassessedRole: RoleCoverage = {
  roleId: "role-2",
  title: "UX Designer",
  supported: 0,
  total: 0,
  assessed: 0,
  href: "/dashboard/gap-check?role=role-2",
};

describe("RoleCoverageList (region 4 — card 2 shell)", () => {
  it("shows an empty state with a next step when there are no target roles (AC3)", () => {
    render(<RoleCoverageList roleCoverage={[]} />);
    expect(screen.getByText(/No target roles yet/)).toBeTruthy();
    const cta = screen.getByRole("link", { name: "Add a target role" });
    expect(cta.getAttribute("href")).toBe("/dashboard/target-roles/new");
  });

  it("renders an assessed role with a progress bar and a view-gap-check link", () => {
    render(<RoleCoverageList roleCoverage={[assessedRole]} />);

    expect(
      screen.getByRole("heading", { name: "Product Manager" })
    ).toBeTruthy();
    expect(screen.getByText(/3 of 6 requirements/)).toBeTruthy();

    const bar = screen.getByRole("progressbar");
    // 3 of 6 = 50%.
    expect(bar.getAttribute("aria-valuenow")).toBe("50");

    const link = screen.getByRole("link", { name: "View gap check" });
    expect(link.getAttribute("href")).toBe("/dashboard/gap-check?role=role-1");
  });

  it("does not draw a 0/0 progress bar for an unassessed role (AC3)", () => {
    render(<RoleCoverageList roleCoverage={[unassessedRole]} />);

    expect(screen.getByText(/Not checked yet/)).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("link", { name: "Run gap check" })).toBeTruthy();
  });
});
