import { describe, it, expect } from "vitest";
import { buildTargetRoleQuickList } from "./quick-list";
import type { TargetRoleListItem, RoleRequirementItem } from "./queries";

function role(id: string, title: string): TargetRoleListItem {
  return {
    id,
    title,
    company: null,
    job_description: null,
    created_at: "2026-12-01T00:00:00.000Z",
  };
}

function req(
  id: string,
  roleId: string,
  source: RoleRequirementItem["source"]
): RoleRequirementItem {
  return {
    id,
    target_role_id: roleId,
    requirement_text: `req ${id}`,
    source,
    reference_item_id: null,
  };
}

describe("buildTargetRoleQuickList", () => {
  it("counts each role's requirements and summarises their sources (AC1)", () => {
    const roles = [role("r1", "UX Designer"), role("r2", "Product Manager")];
    const requirements = [
      req("a", "r1", "framework"),
      req("b", "r1", "framework"),
      req("c", "r1", "onet"),
      req("d", "r2", "job_description"),
    ];

    const items = buildTargetRoleQuickList(roles, requirements);

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      id: "r1",
      title: "UX Designer",
      href: "/dashboard/target-roles/r1",
      requirementCount: 3,
    });
    // Framework shown once (deduped), in fixed order before O*NET.
    expect(items[0].sourceTags.map((t) => t.label)).toEqual([
      "Framework",
      "O*NET",
    ]);
    expect(items[1]).toMatchObject({ id: "r2", requirementCount: 1 });
    expect(items[1].sourceTags.map((t) => t.label)).toEqual([
      "Job description",
    ]);
  });

  it("keeps the role order it was given (newest-first from the query)", () => {
    const roles = [role("r2", "Second"), role("r1", "First")];
    const items = buildTargetRoleQuickList(roles, []);
    expect(items.map((i) => i.id)).toEqual(["r2", "r1"]);
  });

  it("gives a role with no requirements a zero count and no badges (non-happy)", () => {
    const items = buildTargetRoleQuickList([role("r1", "Lonely role")], []);
    expect(items[0].requirementCount).toBe(0);
    expect(items[0].sourceTags).toEqual([]);
  });

  it("returns an empty list when there are no roles", () => {
    expect(buildTargetRoleQuickList([], [])).toEqual([]);
  });

  it("ignores requirements whose role is not in the list", () => {
    const items = buildTargetRoleQuickList(
      [role("r1", "Kept")],
      [req("x", "orphan", "framework")]
    );
    expect(items[0].requirementCount).toBe(0);
  });
});
