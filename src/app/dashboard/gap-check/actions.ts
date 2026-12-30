"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getTargetRoleById,
  getRequirementForRole,
  getRequirementsForRoles,
} from "@/lib/target-roles/queries";
import {
  classifyRoleRequirements,
  saveAssessments,
} from "@/lib/gap/classifier";
import { guardedRun } from "@/lib/idempotency/server";

/**
 * Run the grounded gap check for one target role on demand (ADR-0012): classify every
 * requirement against the user's evidence and persist the results. Deliberately a user
 * action (one model call per requirement, ADR-0011), never run on page load.
 *
 * Defence in depth: this is its own endpoint, so it re-checks auth and role ownership
 * rather than trusting the page that rendered the button.
 */
export async function runGapCheck(formData: FormData): Promise<void> {
  const roleId = String(formData.get("roleId") ?? "");
  if (!roleId) {
    return;
  }
  const requestId = String(formData.get("request_id") ?? "");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  // RLS scopes this to the owner; a role the caller does not own comes back null.
  const role = await getTargetRoleById(supabase, roleId);
  if (!role) {
    return;
  }

  const requirements = await getRequirementsForRoles(supabase, [roleId]);
  if (requirements.length === 0) {
    return;
  }

  // Idempotent run (PenTest F-04): one model call per requirement, so a replayed
  // submit of the same request id must not re-classify and double-charge. The id
  // is claimed only here — after the ownership/empty-set early returns — so those
  // never consume it.
  await guardedRun(
    supabase,
    { requestId, userId: user.id, operation: "run_gap_check" },
    async () => {
      const gaps = await classifyRoleRequirements(
        requirements.map((req) => ({ id: req.id, text: req.requirement_text }))
      );
      await saveAssessments(gaps, { userId: user.id, targetRoleId: roleId });
    }
  );

  revalidatePath("/dashboard/gap-check");
}

/** What one per-requirement classification call reports back to the client loop. */
export type ClassifyRequirementOutcome = "classified" | "skipped";

/**
 * Classify ONE requirement of a target role and persist its assessment (card F4).
 *
 * The gap check spends ~one model call per requirement (ADR-0011), so the client
 * drives the requirements one at a time and shows an N-of-M counter as each resolves
 * instead of a single indefinite spinner. This action is that single step: same
 * grounded classifier, same RLS-scoped evidence, same accept-nothing-foreign checks
 * as the batch `runGapCheck` — it just does one requirement and returns.
 *
 * Defence in depth (as `runGapCheck`): its own endpoint re-checks auth, role
 * ownership, and that the requirement really belongs to the role, rather than
 * trusting the page that rendered the button. A result row is idempotent per
 * requirement (upsert on `role_requirement_id`) and the per-call request id dedupes
 * an at-least-once redelivery of the same step.
 */
export async function classifyRequirementForRole(input: {
  roleId: string;
  requirementId: string;
  requestId: string;
}): Promise<ClassifyRequirementOutcome> {
  const roleId = String(input.roleId ?? "");
  const requirementId = String(input.requirementId ?? "");
  if (!roleId || !requirementId) {
    return "skipped";
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  // RLS scopes this to the owner; a role the caller does not own comes back null.
  const role = await getTargetRoleById(supabase, roleId);
  if (!role) {
    return "skipped";
  }

  // Reject a requirement id that isn't part of this role (don't classify a foreign one).
  const requirement = await getRequirementForRole(
    supabase,
    roleId,
    requirementId
  );
  if (!requirement) {
    return "skipped";
  }

  await guardedRun(
    supabase,
    {
      requestId: input.requestId,
      userId: user.id,
      operation: `run_gap_check:${requirementId}`,
    },
    async () => {
      const gaps = await classifyRoleRequirements([
        { id: requirement.id, text: requirement.requirement_text },
      ]);
      await saveAssessments(gaps, { userId: user.id, targetRoleId: roleId });
    }
  );

  revalidatePath("/dashboard/gap-check");
  return "classified";
}
