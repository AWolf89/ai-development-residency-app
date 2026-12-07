"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  startInvestigation,
  acceptFinding,
  rejectFinding,
  defaultDeps,
  type InvestigationResult,
} from "./orchestrator";
import type { Finding, Requirement } from "./types";
import { guardedRun } from "@/lib/idempotency/server";

/**
 * Thin Server Actions for the Evidence Investigation Agent (EIA 4). Each resolves the signed-in
 * user and delegates to the tested orchestrator with production deps; no business logic lives
 * here (Humble Object, CLAUDE.md §3). The Gap Check UI (EIA 6) calls these and renders the
 * returned finding for the user's accept / edit / reject decision.
 */

const GAP_CHECK_PATH = "/dashboard/gap-check";

async function requireUserId(): Promise<string> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return user.id;
}

/** Investigate one requirement to a proposed finding (no write). */
export async function startInvestigationAction(params: {
  requirement: Requirement;
  searchBudget?: number;
  /** Per-open idempotency id (PenTest F-04); omit from an older client (degrades to no guard). */
  requestId?: string;
}): Promise<InvestigationResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const userId = user.id;
  const deps = await defaultDeps(userId);

  // Idempotent start (PenTest F-04): the ReAct search loop spends model tokens, so a
  // replayed start of the same request id must not re-run it. On a duplicate the
  // first delivery already produced a finding, so return a benign no-finding result
  // (the UI shows "unchanged — try again later").
  const outcome = await guardedRun(
    supabase,
    { requestId: params.requestId, userId, operation: "start_investigation" },
    () =>
      startInvestigation(deps, {
        requirement: params.requirement,
        searchBudget: params.searchBudget,
      })
  );
  if (outcome.status === "duplicate") {
    return {
      state: {
        status: "complete",
        requirement: params.requirement,
        searchBudget: 1,
        searchCount: 0,
        failureCount: 0,
      },
      finding: null,
    };
  }
  return outcome.value;
}

/**
 * Accept the (possibly edited) finding: persist it as an investigated assessment.
 *
 * Naturally idempotent (PenTest F-04): the persist is an upsert on `role_requirement_id`, so a
 * replay overwrites the same assessment row (no duplicate), and no model call is made here — the
 * ReAct search ran in `startInvestigationAction`. It therefore needs no request id.
 */
export async function acceptFindingAction(params: {
  requirement: Requirement;
  targetRoleId: string;
  finding: Finding;
}): Promise<InvestigationResult> {
  const userId = await requireUserId();
  const result = await acceptFinding(await defaultDeps(userId), {
    userId,
    requirement: params.requirement,
    targetRoleId: params.targetRoleId,
    finding: params.finding,
  });
  revalidatePath(GAP_CHECK_PATH);
  return result;
}

/** Reject the finding: leave the assessment unchanged. */
export async function rejectFindingAction(params: {
  requirement: Requirement;
  finding: Finding;
}): Promise<InvestigationResult> {
  await requireUserId();
  return rejectFinding({
    requirement: params.requirement,
    finding: params.finding,
  });
}
