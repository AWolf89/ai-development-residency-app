"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getFlowRunMeta,
  getProjectRunMeta,
  type FlowRunMeta,
} from "@/lib/flow/queries";
import { getProjectMap } from "@/lib/flow/project-map-queries";
import type { ProjectMap } from "@/lib/flow/project-map";
import {
  startRun,
  advanceRun,
  completeStep,
  skipStep,
  skipFile,
  resumeRun,
  getRun,
  defaultDeps,
  type OrchestrationRunResult,
} from "./orchestrator";

/**
 * Thin Server Actions for the orchestration layer (ADR-0026). Each resolves the signed-in user and
 * delegates to the tested orchestrator with production deps; no business logic lives here (Humble
 * Object, CLAUDE.md §3). A flow UI would call `startRunAction` on an uploaded file, `advanceRunAction`
 * to propose the current step, then the step's OWN agent action to save (its HITL gate), then
 * `completeStepAction` to advance. `resumeRunAction` recovers a failed step.
 */

async function requireUserId(): Promise<string> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return user.id;
}

/** Begin an orchestrated flow anchored to an uploaded file. */
export async function startRunAction(params: {
  fileId: string;
}): Promise<OrchestrationRunResult> {
  const userId = await requireUserId();
  return startRun(await defaultDeps(userId), { userId, fileId: params.fileId });
}

/**
 * Begin a PROJECT-scoped flow (ADR-0035, card 60): anchor to a project and fan out over its files.
 * The orchestrator enumerates the project's files into the coverage ledger; a project that is not the
 * user's is refused there. The project page guards the empty-project case (no files) before calling
 * this, so no empty run is wasted (card 61, AC5).
 */
export async function startProjectRunAction(params: {
  projectId: string;
}): Promise<OrchestrationRunResult> {
  const userId = await requireUserId();
  return startRun(await defaultDeps(userId), {
    userId,
    projectId: params.projectId,
  });
}

/**
 * Read the FOCUSED file's display metadata for a run (its name, whether its interview is complete, the
 * record the review step reviews). The project wizard calls this after a transition changes the file
 * in focus, so the per-file panels re-label and the review step finds its newly-saved record. It only
 * READS and RLS-scopes to the owner; null when the run is not the user's. No reasoning, no save (AC1).
 */
export async function getRunFocusAction(params: {
  runId: string;
}): Promise<FlowRunMeta | null> {
  await requireUserId();
  const supabase = await createClient();
  return getFlowRunMeta(supabase, params.runId);
}

/** Run the current step's propose entry point and open its review gate. */
export async function advanceRunAction(params: {
  runId: string;
}): Promise<OrchestrationRunResult> {
  const userId = await requireUserId();
  return advanceRun(await defaultDeps(userId), { runId: params.runId, userId });
}

/** Record that the current step's own agent save (its HITL gate) succeeded, and advance. */
export async function completeStepAction(params: {
  runId: string;
}): Promise<OrchestrationRunResult> {
  const userId = await requireUserId();
  return completeStep(await defaultDeps(userId), {
    runId: params.runId,
    userId,
  });
}

/** Skip the current step and advance. */
export async function skipStepAction(params: {
  runId: string;
}): Promise<OrchestrationRunResult> {
  const userId = await requireUserId();
  return skipStep(await defaultDeps(userId), { runId: params.runId, userId });
}

/** Skip the whole focused file of a project run and advance to the next file (card 61, AC4). */
export async function skipFileAction(params: {
  runId: string;
}): Promise<OrchestrationRunResult> {
  const userId = await requireUserId();
  return skipFile(await defaultDeps(userId), { runId: params.runId, userId });
}

/** Resume a failed run: re-open the failed step so it can be advanced again. */
export async function resumeRunAction(params: {
  runId: string;
}): Promise<OrchestrationRunResult> {
  const userId = await requireUserId();
  return resumeRun(await defaultDeps(userId), { runId: params.runId, userId });
}

/**
 * Read the terminal project map for a completed project run (card 62, ADR-0035): the project-scoped
 * Gap Check + Investigation Queue (derive-on-read, no model call). Resolves the run's project via the
 * RLS-scoped metadata read, so a run that is not the user's (or not a project run) returns null. The
 * client wizard calls this once the run reaches `complete`.
 */
export async function getProjectMapAction(params: {
  runId: string;
}): Promise<ProjectMap | null> {
  const userId = await requireUserId();
  const supabase = await createClient();
  const meta = await getProjectRunMeta(supabase, params.runId);
  if (!meta) return null;
  return getProjectMap(supabase, userId, meta.projectId);
}

/** Read the current position (and the Investigation Queue once complete). */
export async function getRunAction(params: {
  runId: string;
}): Promise<OrchestrationRunResult> {
  const userId = await requireUserId();
  return getRun(await defaultDeps(userId), { runId: params.runId, userId });
}
