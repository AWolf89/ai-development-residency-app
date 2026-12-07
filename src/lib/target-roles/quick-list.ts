/**
 * Pure projection for the dashboard's "Your target roles" quick-list (build order 49).
 *
 * The right rail surfaces every target role with its requirement count and the distinct
 * provenance badges across its requirements (Framework / O*NET / Job description), each
 * linking to that role's overview. This is a derive-on-read view-model over the existing
 * target-role and requirement reads — no new table, no stored state. Kept pure (free of
 * Supabase and React) so it is unit-tested with canned inputs (Humble Object, CLAUDE.md §3).
 */
import type { TargetRoleListItem, RoleRequirementItem } from "./queries";
import {
  summarizeRequirementSources,
  type RequirementSourceTag,
} from "./presentation";

/** One display-ready row of the target-roles quick-list. */
export type TargetRoleQuickItem = {
  id: string;
  title: string;
  /** Deep-link to the role's overview. */
  href: string;
  /** How many requirements the role has. */
  requirementCount: number;
  /** The distinct provenance badges across the role's requirements, in a fixed order. */
  sourceTags: RequirementSourceTag[];
};

/**
 * Shape the user's target roles (newest first, as queried) into quick-list rows, counting
 * each role's requirements and summarising their sources. A role with no requirements shows
 * a zero count and no badges — honest, never a broken row.
 */
export function buildTargetRoleQuickList(
  roles: TargetRoleListItem[],
  requirements: RoleRequirementItem[]
): TargetRoleQuickItem[] {
  const byRole = new Map<string, RoleRequirementItem[]>();
  for (const requirement of requirements) {
    const list = byRole.get(requirement.target_role_id) ?? [];
    list.push(requirement);
    byRole.set(requirement.target_role_id, list);
  }

  return roles.map((role) => {
    const reqs = byRole.get(role.id) ?? [];
    return {
      id: role.id,
      title: role.title,
      href: `/dashboard/target-roles/${role.id}`,
      requirementCount: reqs.length,
      sourceTags: summarizeRequirementSources(reqs),
    };
  });
}
