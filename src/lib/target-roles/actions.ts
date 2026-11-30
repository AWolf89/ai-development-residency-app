"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { saveTargetRole } from "./save";
import {
  createSupabaseTargetRoleRepository,
  createSupabaseOverviewRepository,
  searchRoleTitles,
  getOccupationAttributes,
  getFrameworkRoleSkills,
  getSpecializationRequirements,
} from "./repository";
import { confirmJobFunction } from "./overview";
import {
  buildRequirementsFromOccupation,
  type OccupationSuggestion,
  type RoleSource,
} from "./occupation";

/**
 * Result shape returned to the form via `useActionState`.
 * `error` shows a problem (e.g. AC9); `notice` confirms a successful save.
 */
export type TargetRoleState = {
  error?: string;
  notice?: string;
};

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Thin Server Action: reads the form, resolves the signed-in user, and delegates
 * to the tested `saveTargetRole` orchestration. Runs only on the explicit
 * "Confirm & save" step (AC3); no business logic lives here.
 */
export async function saveTargetRoleAction(
  _prevState: TargetRoleState | undefined,
  formData: FormData
): Promise<TargetRoleState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const requirements = formData
    .getAll("requirements")
    .filter((v): v is string => typeof v === "string");

  const input = {
    title: field(formData, "title"),
    jobDescription: field(formData, "job_description"),
    requirements,
  };
  const recordId = field(formData, "record_id") || null;

  // The title path saves without requiring a job description and records which
  // O*NET occupation the requirements were derived from.
  const isTitlePath = field(formData, "mode") === "title";
  const occupationCode = field(formData, "source_occupation_code");
  const sourceOccupation =
    isTitlePath && occupationCode
      ? {
          title: field(formData, "source_occupation_title"),
          code: occupationCode,
        }
      : null;

  const repo = createSupabaseTargetRoleRepository(supabase);

  let result;
  try {
    result = await saveTargetRole(repo, {
      userId: user.id,
      input,
      recordId,
      requireJobDescription: !isTitlePath,
      sourceOccupation,
    });
  } catch {
    return { error: "Could not save your target role. Please try again." };
  }

  if (!result.ok) {
    return { error: result.error };
  }

  revalidatePath("/dashboard");
  return { notice: "Saved." };
}

/**
 * Thin Server Action: delete one of the signed-in user's target roles. Reached
 * only from the edit page's explicit confirm step. RLS scopes the delete to the
 * owner and dependents cascade in the DB, so no business logic lives here.
 */
export async function deleteTargetRoleAction(
  roleId: string
): Promise<TargetRoleState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const repo = createSupabaseTargetRoleRepository(supabase);
  try {
    await repo.deleteTargetRole(roleId);
  } catch {
    return { error: "Could not delete that target role. Please try again." };
  }

  revalidatePath("/dashboard");
  return { notice: "Deleted." };
}

/**
 * Thin Server Action: persist a user-confirmed framework job-function link on a
 * role (the HITL accept from the overview's "closest match?" prompt, ADR-0028).
 * RLS scopes the write to the owner; the tested `confirmJobFunction` does the work.
 */
export async function confirmJobFunctionAction(
  roleId: string,
  code: string
): Promise<TargetRoleState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const repo = createSupabaseOverviewRepository(supabase);
  let linked: boolean;
  try {
    linked = await confirmJobFunction(repo, roleId, code);
  } catch {
    return { error: "Could not confirm the match. Please try again." };
  }

  if (!linked) {
    return { error: "That role could not be matched to the framework." };
  }

  revalidatePath(`/dashboard/target-roles/${roleId}`);
  return { notice: "Linked." };
}

/**
 * Title-path autosuggest: return ranked O*NET occupation suggestions for a typed
 * prefix. Called from the client typeahead as the user types. Returns [] when
 * signed out or the prefix is too short (the page itself guards the route).
 */
export async function suggestOccupationsAction(
  prefix: string
): Promise<OccupationSuggestion[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return [];
  }
  // Framework roles (UX Designer, Product Manager, …) and O*NET occupations.
  return searchRoleTitles(supabase, prefix);
}

/**
 * Title-path derivation: turn a chosen title into a starter requirement list the
 * user then edits. A Framework job-function uses its own curated skills; a
 * Framework specialization uses its tasks plus related-role skills; an O*NET
 * occupation uses its importance-ranked SOC attributes.
 */
export async function deriveRequirementsAction(
  source: RoleSource,
  code: string
): Promise<{ requirements: string[] }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }
  if (source === "framework") {
    return { requirements: await getFrameworkRoleSkills(supabase, code) };
  }
  if (source === "specialization") {
    return {
      requirements: await getSpecializationRequirements(supabase, code),
    };
  }
  const attributes = await getOccupationAttributes(supabase, code);
  return { requirements: buildRequirementsFromOccupation(attributes) };
}
