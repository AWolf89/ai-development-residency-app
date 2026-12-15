/**
 * Server-only data access for the terminal PROJECT MAP (card 62, ADR-0035). A logic-free Humble
 * Object: it READS the signals / scope / role data the map needs and delegates every decision to the
 * pure selectors in `project-map.ts`. No writes, no reasoning, no new table, no model call (AC2/AC4);
 * Row-Level Security scopes every read to the signed-in owner, and each read is also project- or
 * user-filtered defensively. Tested indirectly via the pure selectors it composes (like the other
 * per-feature query modules), so it is not in the coverage include.
 */
import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { collectSignals } from "@/lib/investigations/signals";
import { buildQueue } from "@/lib/investigations/build";
import {
  getTargetRoles,
  getRequirementsForRoles,
} from "@/lib/target-roles/queries";
import { getAssessmentsForRole } from "@/lib/gap/queries";
import {
  assembleGapRows,
  scopeSignalsToProject,
  type ProjectEvidenceScope,
  type ProjectMap,
} from "./project-map";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Collect the ids of a project's own evidence — its files, its decision records, and the interview
 * sessions anchored to it — so the queue can be scoped to them (AC3). RLS already limits every read to
 * the owner; the explicit `user_id` / `project_id` filters are defence in depth.
 */
export async function getProjectEvidenceScope(
  supabase: ServerClient,
  userId: string,
  projectId: string
): Promise<ProjectEvidenceScope> {
  const [files, records, sessions] = await Promise.all([
    supabase
      .from("files")
      .select("id")
      .eq("user_id", userId)
      .eq("project_id", projectId),
    supabase
      .from("decision_records")
      .select("id")
      .eq("user_id", userId)
      .eq("project_id", projectId),
    supabase
      .from("interview_sessions")
      .select("id")
      .eq("user_id", userId)
      .eq("project_id", projectId),
  ]);

  const ids = (rows: { data: unknown }): string[] =>
    ((rows.data ?? []) as { id: string }[]).map((r) => r.id);

  return {
    fileIds: ids(files),
    recordIds: ids(records),
    sessionIds: ids(sessions),
  };
}

/**
 * Build the terminal project map: the project-scoped Investigation Queue plus the Gap Check for the
 * user's active target role (the newest, matching the Gap Check page's default). Each part reuses an
 * existing derive-on-read pipeline; the only new work is the pure scoping step. `gap` is null when the
 * user has no target role to compare against.
 */
export async function getProjectMap(
  supabase: ServerClient,
  userId: string,
  projectId: string
): Promise<ProjectMap> {
  const [signals, scope, roles] = await Promise.all([
    collectSignals(supabase, userId),
    getProjectEvidenceScope(supabase, userId, projectId),
    getTargetRoles(supabase, userId),
  ]);

  const queue = buildQueue(scopeSignalsToProject(signals, scope));

  const role = roles[0];
  if (!role) {
    return { queue, gap: null };
  }

  const [requirements, assessments] = await Promise.all([
    getRequirementsForRoles(supabase, [role.id]),
    getAssessmentsForRole(supabase, role.id),
  ]);
  const view = assembleGapRows(requirements, assessments);

  return {
    queue,
    gap: {
      ...view,
      roleId: role.id,
      roleTitle: role.company ? `${role.title}, ${role.company}` : role.title,
      requirementCount: requirements.length,
    },
  };
}
