/**
 * Read-only display queries for the guided-flow wizard page (MVP 2 Phase 4 follow-up). These only
 * READ — the heading's file name and whether the linked interview sub-session has completed — so
 * the page can render without re-running any agent. All orchestration mutations go through the
 * tested Server Actions in src/lib/orchestrator/actions.ts; nothing here writes or reasons (AC1).
 * RLS scopes every table to the signed-in owner.
 */
import type { createClient } from "@/lib/supabase/server";
import type { CoverageLedger, CoverageStatus } from "@/lib/orchestrator/types";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type FlowRunMeta = {
  fileId: string;
  fileName: string;
  /** The interview step's sub-FSM owns its own completion; true once its session is `complete`. */
  interviewComplete: boolean;
  /**
   * The record the review step reviews — the newest record the propose step linked to this file —
   * so the review panel rehydrates on reopen (when `advanceRun`'s proposal payload isn't in hand).
   * Mirrors the orchestrator's own `linkedRecordIds(fileId)[0]`. Null until a record exists.
   */
  reviewRecordId: string | null;
};

/**
 * Resolve the display metadata for one run: the anchored file's name and whether the linked
 * interview session (if any) has reached `complete`. Returns null when the run is not the user's.
 */
export async function getFlowRunMeta(
  supabase: ServerClient,
  runId: string
): Promise<FlowRunMeta | null> {
  const { data: run } = await supabase
    .from("orchestration_runs")
    .select("file_id, interview_session_id")
    .eq("id", runId)
    .maybeSingle();
  if (!run) return null;
  const fileId = run.file_id as string;

  const { data: file } = await supabase
    .from("files")
    .select("file_name")
    .eq("id", fileId)
    .maybeSingle();

  let interviewComplete = false;
  const sessionId = run.interview_session_id as string | null;
  if (sessionId) {
    const { data: session } = await supabase
      .from("interview_sessions")
      .select("status")
      .eq("id", sessionId)
      .maybeSingle();
    interviewComplete =
      (session as { status?: string } | null)?.status === "complete";
  }

  const { data: links } = await supabase
    .from("evidence_links")
    .select("decision_record_id, created_at")
    .eq("file_id", fileId)
    .not("decision_record_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1);
  const reviewRecordId =
    ((links ?? [])[0] as { decision_record_id?: string } | undefined)
      ?.decision_record_id ?? null;

  return {
    fileId,
    fileName: (file as { file_name?: string } | null)?.file_name ?? "your file",
    interviewComplete,
    reviewRecordId,
  };
}

/** One file in a project run's progress list: its id, display name, and outer coverage status. */
export type ProjectRunFile = {
  id: string;
  name: string;
  status: CoverageStatus;
};

/** The display metadata for a PROJECT run (ADR-0035, card 61): the project and its per-file progress. */
export type ProjectRunMeta = {
  projectId: string;
  projectName: string;
  /** The project's files in walk (upload) order, each with its coverage status from the ledger. */
  files: ProjectRunFile[];
};

/**
 * Resolve a project run's display metadata: the anchoring project's name and the per-file progress
 * list the wizard's rail shows (card 61, AC2). The outer status of each file is read from the run's
 * durable `coverage` ledger (card 58); the names and walk order come from the files table (upload
 * order, matching the orchestrator's own enumeration). Returns null when the run is not a project run
 * (no `project_id`) or not the user's. Read-only and RLS-scoped to the owner; nothing reasons (AC1).
 */
export async function getProjectRunMeta(
  supabase: ServerClient,
  runId: string
): Promise<ProjectRunMeta | null> {
  const { data: run } = await supabase
    .from("orchestration_runs")
    .select("project_id, coverage")
    .eq("id", runId)
    .maybeSingle();
  const projectId = (run as { project_id?: string | null } | null)?.project_id;
  if (!run || !projectId) return null;
  const coverage = ((run as { coverage?: CoverageLedger }).coverage ??
    {}) as CoverageLedger;

  const { data: project } = await supabase
    .from("projects")
    .select("name")
    .eq("id", projectId)
    .maybeSingle();

  const { data: fileRows } = await supabase
    .from("files")
    .select("id, file_name")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });

  // The coverage ledger is the source of truth for which files the run walks and each file's status;
  // the files query supplies names + walk order. A file in the ledger but missing from the table
  // (deleted after the run began) is dropped — it can no longer be walked.
  const files: ProjectRunFile[] = (
    (fileRows ?? []) as {
      id: string;
      file_name: string | null;
    }[]
  )
    .filter((f) => f.id in coverage)
    .map((f) => ({
      id: f.id,
      name: f.file_name ?? "Untitled file",
      status: coverage[f.id],
    }));

  return {
    projectId,
    projectName: (project as { name?: string } | null)?.name ?? "Your project",
    files,
  };
}

/**
 * The newest still-running project run for a project, so the project page can OPEN it (resume) instead
 * of starting a duplicate (card 61, AC3). A run is active while it has not reached `complete`. Returns
 * null when none exists. Read-only and RLS-scoped to the owner.
 */
export async function getActiveProjectRunId(
  supabase: ServerClient,
  projectId: string
): Promise<string | null> {
  const { data } = await supabase
    .from("orchestration_runs")
    .select("id")
    .eq("project_id", projectId)
    .neq("status", "complete")
    .order("updated_at", { ascending: false })
    .limit(1);
  return ((data ?? [])[0] as { id?: string } | undefined)?.id ?? null;
}

/**
 * The set of file ids that have finished at least one guided-flow run (card 56, AC4). A file is
 * "covered" once an orchestration run anchored to it reached `complete`, so the Sources list and the
 * file detail page can mark walked files instead of showing them as endless to-dos. Read-only and
 * RLS-scoped to the signed-in owner; nothing here reasons or writes (Humble Object).
 */
export async function getCompletedRunFileIds(
  supabase: ServerClient
): Promise<Set<string>> {
  const { data } = await supabase
    .from("orchestration_runs")
    .select("file_id")
    .eq("status", "complete");
  return new Set(
    (data ?? [])
      .map((row) => (row as { file_id?: string }).file_id)
      .filter((id): id is string => typeof id === "string")
  );
}
