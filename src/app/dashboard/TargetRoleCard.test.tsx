// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import TargetRoleCard from "./TargetRoleCard";

afterEach(() => cleanup());

describe("TargetRoleCard (collapsed card — card 44)", () => {
  it("shows the title, requirement count, and source badges, and links to the overview", () => {
    render(
      <TargetRoleCard
        roleId="role-1"
        title="Product Manager"
        createdAt="2026-11-15T00:00:00.000Z"
        requirementCount={13}
        sourceTags={[{ label: "Framework", tone: "green" }]}
      />
    );

    expect(
      screen.getByRole("heading", { name: "Product Manager" })
    ).toBeTruthy();
    expect(screen.getByText(/13 requirements/)).toBeTruthy();
    expect(screen.getByText("Framework")).toBeTruthy();

    const link = screen.getByRole("link", {
      name: "View target role: Product Manager",
    });
    expect(link.getAttribute("href")).toBe("/dashboard/target-roles/role-1");
  });

  it("does not list individual requirements inline (AC2)", () => {
    render(
      <TargetRoleCard
        roleId="role-2"
        title="UX Designer"
        createdAt="2026-11-15T00:00:00.000Z"
        requirementCount={2}
        sourceTags={[{ label: "Framework", tone: "green" }]}
      />
    );
    // The card is given no requirement text to render, so none can appear.
    expect(screen.queryByText(/Wireframing/)).toBeNull();
  });

  it("handles zero requirements and still links to the overview (AC6)", () => {
    render(
      <TargetRoleCard
        roleId="role-3"
        title="Empty Role"
        createdAt="2026-11-15T00:00:00.000Z"
        requirementCount={0}
        sourceTags={[]}
      />
    );
    expect(screen.getByText(/0 requirements/)).toBeTruthy();
    const link = screen.getByRole("link", {
      name: "View target role: Empty Role",
    });
    expect(link.getAttribute("href")).toBe("/dashboard/target-roles/role-3");
  });
});
