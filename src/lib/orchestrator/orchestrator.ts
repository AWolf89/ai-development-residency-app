import "server-only";
import { createClient } from "@/lib/supabase/server";
import { analyzeFile } from "@/lib/file-analysis/orchestrator";
import { isAnalyzed } from "@/lib/file-analysis/analyze";
import { reconcileFile } from "@/lib/file-analysis/reconciliation/orchestrator";
import { proposeFromFile } from "@/lib/file-analysis/proposal/orchestrator";
import {
  startInterview,
  startTimelineInterview,
  defaultDeps as interviewDeps,
} from "@/lib/interview/orchestrator";
import {
  startReview,
  defaultDeps as reviewerDeps,
} from "@/lib/reviewer/orchestrator";
import { collectSignals } from "@/lib/investigations/signals";
import { buildQueue } from "@/lib/investigations/build";
import type { InvestigationItem } from "@/lib/investigations/types";
import { createRun, reduce } from "./machine";
import {
  createProjectRun,
  reduceProject,
  type ProjectRunState,
} from "./cursor";
import type { OrchestrationRunRow } from "./queries";
import type {
  CoverageLedger,
  OrchestrationEvent,
  OrchestrationState,
  StepKey,
  StepLedger,
} from "./types";

/**
 * The thin orchestration boundary (ADR-0026) — the `server-only` Humble Object that drives the pure
 * router (machine.ts). It SEQUENCES the existing per-agent entry points (analyze → reconcile →
 * propose → interview → review) and tracks workflow position in one durable row; it re-implements NO agent
 * reasoning (AC1). Every evidence side effect still passes its own agent's accept-only HITL gate
 * (AC2) — the orchestrator only ever calls the agents' NON-side-effecting PROPOSE entry points
 * (injected as `runners`), then records that the user's own save happened via `completeStep`. All
 * dependencies are injected so the whole flow is tested with fakes (no network, no DB). RLS scopes
 * every query to the signed-in owner, and each op re-checks ownership defensively (AC5).
 *
 * Project fan-out (ADR-0035, card 60). The same boundary also drives a PROJECT run: `startRun` accepts
 * a `{ projectId }` anchor, enumerates the project's files into the per-file `coverage` ledger (card
 * 58), and walks each file through the SAME inner runners — one file in focus at a time (its id in the
 * row's `file_id`), its outcome recorded in the ledger by the pure OUTER cursor (`cursor.ts`). The
 * single-file path is unchanged; a run is project-anchored iff it carries a coverage ledger. The
 * boundary still saves nothing: each file's side effects pass its own agent's accept-only HITL gate.
 */

/** A domain error for the orchestration boundary (command/query separation: mutations throw). */
export class OrchestrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrchestrationError";
  }
}

// --- Persistence port (Humble Object): the exact Supabase surface the orchestrator uses. ---

export type NewRunRow = {
  user_id: string;
  /** Set for a single-file run; null for a project run, which anchors on project_id (ADR-0035). */
  file_id: string | null;
  project_id: string | null;
  interview_session_id: string | null;
  status: OrchestrationState["status"];
  steps: StepLedger;
  /** The outer per-file coverage ledger; empty ('{}') for a single-file run (card 58). */
  coverage: CoverageLedger;
  cursor: StepKey | null;
  failure_step: StepKey | null;
};
export type RunPatch = Partial<
  Pick<
    OrchestrationRunRow,
    | "status"
    | "steps"
    | "coverage"
    // The focused file of a project run moves as the outer cursor advances (ADR-0035); a single-file
    // run never patches it (its anchor is fixed).
    | "file_id"
    | "cursor"
    | "failure_step"
    | "project_id"
    | "interview_session_id"
  >
>;

export interface OrchestrationRepository {
  createRun(row: NewRunRow): Promise<{ id: string }>;
  getRun(id: string): Promise<OrchestrationRunRow | null>;
  updateRun(id: string, patch: RunPatch): Promise<void>;
}

/**
 * One step's PROPOSE adapter: calls the existing agent's non-side-effecting entry point for the run,
 * returns an opaque proposal `payload` for the UI to render, and optionally a `patch` that records
 * linkage the later steps need (e.g. the interview session id). It MUST NOT persist evidence — that
 * is the agent's own HITL save, invoked separately. All adapters are injected (Dependency Inversion)
 * so the boundary test proves no save ever runs during `advanceRun`.
 */
export type StepRunner = (run: OrchestrationRunRow) => Promise<{
  payload: unknown;
  patch?: RunPatch;
}>;

/** The capabilities the orchestrator depends on — all injectable for tests. */
export type OrchestrationDeps = {
  runners: Record<StepKey, StepRunner>;
  /** The derive-on-read Investigation Queue, surfaced when the flow completes. No queue table. */
  loadQueue: () => Promise<InvestigationItem[]>;
  /**
   * Read back the project id the propose step's accept-only save created for a file (null if none).
   * The orchestrator never saves; it only OBSERVES the agent's own HITL save via `completeStep`, so
   * it learns the created project id by this read — never by a new reasoning or persistence path.
   */
  resolveProjectId: (fileId: string) => Promise<string | null>;
  /**
   * Whether the anchored file has already been through File Analysis (card 57, AC3). The analyze
   * step reuses the existing tagging pipeline; a file tagged earlier must never be analysed twice,
   * so `advanceRun` consults this and auto-skips analyze instead of re-running it. Injected so the
   * boundary test drives both branches without a DB.
   */
  isFileAnalyzed: (fileId: string) => Promise<boolean>;
  /**
   * The ids of the files to walk for a project run, in order (ADR-0035, card 60) — or `null` when the
   * project is not the signed-in user's, so the boundary REFUSES another user's project (AC5). RLS
   * scopes the real query to the owner; the null signal keeps the ownership decision in the tested
   * core, mirroring `loadOwned`. An owned project with no files returns `[]` (a run that completes at
   * once). Injected so the boundary test drives own / not-owned / empty without a DB.
   */
  listProjectFiles: (params: {
    userId: string;
    projectId: string;
  }) => Promise<string[] | null>;
  repo: OrchestrationRepository;
};

/** One rendered proposal handed back to the UI (opaque payload — the orchestrator never reads it). */
export type StepProposal = { step: StepKey; payload: unknown };

export type OrchestrationRunResult = {
  runId: string;
  /** For a single-file run, its step FSM; for a project run, the FOCUSED file's step FSM. */
  state: OrchestrationState;
  /**
   * The OUTER project-run state (per-file coverage + focused file), present only for a project run
   * (ADR-0035). Absent/undefined for a single-file run, which leaves the single-file path unchanged.
   */
  project?: ProjectRunState;
  /** The proposal to review for the step just advanced, when one was produced. */
  proposal: StepProposal | null;
  /** The Investigation Queue, present only once the run is `complete`. */
  queue: InvestigationItem[] | null;
};

/** Rebuild the pure FSM state from the persisted row (ADR-0014 rehydration pattern). */
export function rehydrate(row: OrchestrationRunRow): OrchestrationState {
  return {
    status: row.status,
    steps: row.steps,
    cursor: row.cursor,
    failureStep: row.failure_step,
  };
}

/** The persistable slice of a state (position only). */
function toPatch(state: OrchestrationState): RunPatch {
  return {
    status: state.status,
    steps: state.steps,
    cursor: state.cursor,
    failure_step: state.failureStep,
  };
}

/**
 * The file a single-file step operates on. A run reached by the current flow always has a file_id;
 * project runs (which leave it null and drive files through the outer coverage cursor) arrive in
 * cards 59–60. This guard keeps the single-file steps type-safe against the now-nullable column and
 * fails closed if a step is ever asked to run on a fileless run.
 */
function requireFileId(run: OrchestrationRunRow): string {
  if (run.file_id === null) {
    throw new OrchestrationError("orchestration run has no anchored file");
  }
  return run.file_id;
}

/** Load a run and defensively confirm ownership (RLS is the real guard; this fails closed). */
async function loadOwned(
  deps: OrchestrationDeps,
  runId: string,
  userId: string
): Promise<OrchestrationRunRow> {
  const row = await deps.repo.getRun(runId);
  if (!row || row.user_id !== userId) {
    throw new OrchestrationError("orchestration run not found");
  }
  return row;
}

/** Surface the queue only on completion, so a mid-flow result never pays for the read. */
async function queueIfComplete(
  deps: OrchestrationDeps,
  state: OrchestrationState
): Promise<InvestigationItem[] | null> {
  return state.status === "complete" ? deps.loadQueue() : null;
}

// --- Public operations the Server Actions call (one per user action). ---

/**
 * Start a fresh flow. Anchored to an uploaded FILE (`{ fileId }`) or, for a project run, to a PROJECT
 * (`{ projectId }`, ADR-0035) — which enumerates its files into the coverage ledger. No agent runs
 * yet; call `advanceRun` next.
 */
export async function startRun(
  deps: OrchestrationDeps,
  params:
    { userId: string; fileId: string } | { userId: string; projectId: string }
): Promise<OrchestrationRunResult> {
  if ("projectId" in params) return startProjectRun(deps, params);
  const fresh = createRun();
  const { id } = await deps.repo.createRun({
    user_id: params.userId,
    file_id: params.fileId,
    project_id: null,
    interview_session_id: null,
    status: fresh.status,
    steps: fresh.steps,
    // A single-file run carries no per-file coverage; the ledger stays empty (AC2).
    coverage: {},
    cursor: fresh.cursor,
    failure_step: fresh.failureStep,
  });
  return { runId: id, state: fresh, proposal: null, queue: null };
}

/**
 * Advance the run: run the cursor step's PROPOSE entry point and move to `awaiting_review`, handing
 * the proposal to the user. If the entry point throws, the step is marked `failed` and the run
 * becomes resumable (AC4) — no prior save is touched. A run that is not `running` is returned as-is.
 */
export async function advanceRun(
  deps: OrchestrationDeps,
  params: { runId: string; userId: string }
): Promise<OrchestrationRunResult> {
  const row = await loadOwned(deps, params.runId, params.userId);
  if (isProjectRun(row)) return advanceProjectRun(deps, row);
  const state = rehydrate(row);
  if (state.status !== "running" || state.cursor === null) {
    return {
      runId: params.runId,
      state,
      proposal: null,
      queue: await queueIfComplete(deps, state),
    };
  }
  const step = state.cursor;
  // AC3: never analyse a file twice. When the flow reaches the analyze step on a file that was
  // already analysed, record analyze as skipped (like any skip) and advance to reconcile — the
  // tagging pass is not re-run. All other steps always run their propose entry point.
  if (step === "analyze" && (await deps.isFileAnalyzed(requireFileId(row)))) {
    const next = reduce(state, { type: "step_skipped" });
    await deps.repo.updateRun(params.runId, toPatch(next));
    return {
      runId: params.runId,
      state: next,
      proposal: null,
      queue: await queueIfComplete(deps, next),
    };
  }
  try {
    const { payload, patch } = await deps.runners[step](row);
    const next = reduce(state, { type: "step_proposed" });
    await deps.repo.updateRun(params.runId, { ...patch, ...toPatch(next) });
    return {
      runId: params.runId,
      state: next,
      proposal: { step, payload },
      queue: null,
    };
  } catch {
    const next = reduce(state, { type: "step_failed" });
    await deps.repo.updateRun(params.runId, toPatch(next));
    return { runId: params.runId, state: next, proposal: null, queue: null };
  }
}

/**
 * When the PROPOSE step's save is the one being accepted, read back the project that save created
 * and record its id on the run, so the later interview step anchors to it (timeline-anchored
 * Decision-Point Interview, ADR-0021). This is a position-only patch over an existing column — no
 * new reasoning, no new save path. It fires once (only while `project_id` is still unset) and only
 * for the propose step; every other accept returns an empty patch.
 */
async function projectLinkOnAccept(
  deps: OrchestrationDeps,
  row: OrchestrationRunRow,
  state: OrchestrationState
): Promise<RunPatch> {
  const acceptingPropose =
    state.status === "awaiting_review" && state.cursor === "propose";
  if (!acceptingPropose || row.project_id !== null) return {};
  const projectId = await deps.resolveProjectId(requireFileId(row));
  return projectId ? { project_id: projectId } : {};
}

/**
 * Record that the cursor step's own agent HITL save succeeded (the gate fired outside the
 * orchestrator — AC2) and advance to the next step. Ignored unless the step is `awaiting_review`.
 * On a propose accept it also captures the created project id (`projectLinkOnAccept`).
 */
export async function completeStep(
  deps: OrchestrationDeps,
  params: { runId: string; userId: string }
): Promise<OrchestrationRunResult> {
  const row = await loadOwned(deps, params.runId, params.userId);
  if (isProjectRun(row)) return completeProjectStep(deps, row);
  const state = rehydrate(row);
  const linkPatch = await projectLinkOnAccept(deps, row, state);
  const next = reduce(state, { type: "step_accepted" });
  await deps.repo.updateRun(params.runId, { ...linkPatch, ...toPatch(next) });
  return {
    runId: params.runId,
    state: next,
    proposal: null,
    queue: await queueIfComplete(deps, next),
  };
}

/** The user skipped the cursor step; advance without saving it. */
export async function skipStep(
  deps: OrchestrationDeps,
  params: { runId: string; userId: string }
): Promise<OrchestrationRunResult> {
  const row = await loadOwned(deps, params.runId, params.userId);
  if (isProjectRun(row)) return skipProjectStep(deps, row);
  const next = reduce(rehydrate(row), { type: "step_skipped" });
  await deps.repo.updateRun(params.runId, toPatch(next));
  return {
    runId: params.runId,
    state: next,
    proposal: null,
    queue: await queueIfComplete(deps, next),
  };
}

/**
 * Skip the entire focused FILE of a project run (ADR-0035, card 61, AC4): mark it `skipped` in the
 * coverage ledger and advance the outer cursor to the next file — distinct from `skipStep`, which
 * only skips one inner step of the current file. This is a position-only transition already defined
 * by the pure outer cursor (`file_skipped`); it saves nothing. Only valid for a project run, and only
 * while a file is in focus (a failed file must be resumed first — the pure cursor ignores it when
 * failed). A single-file run has no file-level skip.
 */
export async function skipFile(
  deps: OrchestrationDeps,
  params: { runId: string; userId: string }
): Promise<OrchestrationRunResult> {
  const row = await loadOwned(deps, params.runId, params.userId);
  if (!isProjectRun(row)) {
    throw new OrchestrationError("skipFile is only valid for a project run");
  }
  const state = rehydrateProject(row, await orderedProjectFileIds(deps, row));
  const next = reduceProject(state, { type: "file_skipped" });
  await deps.repo.updateRun(row.id, toProjectPatch(next));
  return projectResult(
    row.id,
    next,
    null,
    await queueIfProjectComplete(deps, next)
  );
}

/** Resume a failed run: re-open the failed step as pending. The caller then calls `advanceRun`. */
export async function resumeRun(
  deps: OrchestrationDeps,
  params: { runId: string; userId: string }
): Promise<OrchestrationRunResult> {
  const row = await loadOwned(deps, params.runId, params.userId);
  if (isProjectRun(row)) return resumeProjectRun(deps, row);
  const next = reduce(rehydrate(row), { type: "resume" });
  await deps.repo.updateRun(params.runId, toPatch(next));
  return { runId: params.runId, state: next, proposal: null, queue: null };
}

/** Read the current position (and, when complete, the Investigation Queue). No side effects. */
export async function getRun(
  deps: OrchestrationDeps,
  params: { runId: string; userId: string }
): Promise<OrchestrationRunResult> {
  const row = await loadOwned(deps, params.runId, params.userId);
  if (isProjectRun(row)) return getProjectRun(deps, row);
  const state = rehydrate(row);
  return {
    runId: params.runId,
    state,
    proposal: null,
    queue: await queueIfComplete(deps, state),
  };
}

// --- Project fan-out (ADR-0035, card 60): drive the pure OUTER cursor (cursor.ts) over a project's
//     files, reusing the SAME inner runners one file at a time. The boundary still saves nothing. ---

/**
 * A run is PROJECT-anchored iff it carries a per-file coverage ledger — or has no focused file, which
 * is how an empty project (zero files) is recorded. A single-file run invariantly keeps a non-null
 * `file_id` and an empty ledger (no op ever changes either), so the two shapes never collide.
 */
function isProjectRun(row: OrchestrationRunRow): boolean {
  return Object.keys(row.coverage ?? {}).length > 0 || row.file_id === null;
}

/**
 * The focused file's INNER status, derived from its ledger. The row has a single `status` column,
 * which for a project run holds the OUTER status; the inner status is a pure function of (steps,
 * cursor, failureStep) — exactly the states `machine.ts` produces — so it needs no column of its own.
 */
function deriveInnerStatus(
  steps: StepLedger,
  cursor: StepKey | null,
  failureStep: StepKey | null
): OrchestrationState["status"] {
  if (cursor === null) return "complete";
  if (failureStep !== null) return "failed";
  if (steps[cursor] === "awaiting_review") return "awaiting_review";
  return "running";
}

/**
 * The durable WALK ORDER of a project run's files (QA F2, card #64). `coverage` is a jsonb column and
 * Postgres does NOT preserve JSON key insertion order (it reorders by key length, then bytewise), so
 * the outer cursor must NOT derive the walk list from `Object.keys(coverage)`: when the persisted focus
 * lands mid-list, the forward-only `nextPendingFile` cursor skips the pending files ordered before it
 * and `settleAndAdvance` completes the run with files never walked. The order instead comes from the
 * SAME source `getProjectRunMeta` uses (the files table, created_at asc — the orchestrator's own
 * enumeration order), intersected with the ledger keys so a file deleted after the run began is dropped
 * (it can no longer be walked). A single-file run has no project anchor, so its ledger keys are its
 * order; a lookup that can't resolve the owned list falls back to the keys (fails safe, not closed).
 */
async function orderedProjectFileIds(
  deps: OrchestrationDeps,
  row: OrchestrationRunRow
): Promise<string[]> {
  const coverage = (row.coverage ?? {}) as CoverageLedger;
  if (row.project_id === null) return Object.keys(coverage);
  const ordered = await deps.listProjectFiles({
    userId: row.user_id,
    projectId: row.project_id,
  });
  if (ordered === null) return Object.keys(coverage);
  return ordered.filter((id) => id in coverage);
}

/**
 * Rebuild the OUTER project-run state from the persisted row (the project analogue of `rehydrate`).
 * The focused file lives in `file_id`; the ledger in `coverage`; the focused file's inner FSM in the
 * same `steps`/`cursor`/`failure_step` columns a single-file run uses, with its status derived. The
 * walk order is supplied by the caller (`orderedProjectFileIds`) — NOT read from jsonb keys (QA F2).
 */
function rehydrateProject(
  row: OrchestrationRunRow,
  orderedFileIds: readonly string[]
): ProjectRunState {
  const coverage = (row.coverage ?? {}) as CoverageLedger;
  const inner: OrchestrationState = {
    status: deriveInnerStatus(row.steps, row.cursor, row.failure_step),
    steps: row.steps,
    cursor: row.cursor,
    failureStep: row.failure_step,
  };
  return {
    status: row.status,
    files: [...orderedFileIds],
    coverage,
    cursor: row.file_id,
    inner,
    failureFile: row.status === "failed" ? row.file_id : null,
  };
}

/**
 * The persistable slice of a project-run state: the OUTER status/coverage/focused file plus the
 * focused file's INNER ledger. `project_id` (the anchor) is never in the patch — it never changes.
 */
function toProjectPatch(state: ProjectRunState): RunPatch {
  return {
    status: state.status,
    coverage: state.coverage,
    file_id: state.cursor,
    steps: state.inner.steps,
    cursor: state.inner.cursor,
    failure_step: state.inner.failureStep,
  };
}

/** Surface the queue only when the whole project run is complete (same policy as `queueIfComplete`). */
async function queueIfProjectComplete(
  deps: OrchestrationDeps,
  state: ProjectRunState
): Promise<InvestigationItem[] | null> {
  return state.status === "complete" ? deps.loadQueue() : null;
}

/** Shape a project-run result: `state` is the FOCUSED file's inner FSM, `project` the outer state. */
function projectResult(
  runId: string,
  state: ProjectRunState,
  proposal: StepProposal | null,
  queue: InvestigationItem[] | null
): OrchestrationRunResult {
  return { runId, state: state.inner, project: state, proposal, queue };
}

/**
 * Forward one inner transition to the focused file, then resolve the file's outer fate: a completed
 * inner flow settles the file (`file_done`) and advances the outer cursor to the next one; a failed
 * inner step fails the file (`file_failed`), leaving prior files intact. The two levels stay
 * explicitly separated — the inner FSM never silently settles a file (cursor.ts).
 */
function applyInner(
  state: ProjectRunState,
  event: OrchestrationEvent
): ProjectRunState {
  const next = reduceProject(state, { type: "inner_event", event });
  if (next.inner.status === "complete") {
    return reduceProject(next, { type: "file_done" });
  }
  if (next.inner.status === "failed") {
    return reduceProject(next, { type: "file_failed" });
  }
  return next;
}

/**
 * Start a project run: enumerate the project's files into a fresh coverage ledger and focus the first
 * (ADR-0035). A project that is not the user's is REFUSED (AC5); an owned empty project completes at
 * once. No agent runs yet; call `advanceRun` next. The boundary never saves — only position is written.
 */
async function startProjectRun(
  deps: OrchestrationDeps,
  params: { userId: string; projectId: string }
): Promise<OrchestrationRunResult> {
  const fileIds = await deps.listProjectFiles({
    userId: params.userId,
    projectId: params.projectId,
  });
  if (fileIds === null) {
    throw new OrchestrationError("orchestration project not found");
  }
  const run = createProjectRun(fileIds);
  const { id } = await deps.repo.createRun({
    user_id: params.userId,
    // The focused file (null for an empty, already-complete project); the project is the anchor.
    file_id: run.cursor,
    project_id: params.projectId,
    interview_session_id: null,
    status: run.status,
    steps: run.inner.steps,
    coverage: run.coverage,
    cursor: run.inner.cursor,
    failure_step: run.inner.failureStep,
  });
  return projectResult(id, run, null, await queueIfProjectComplete(deps, run));
}

/**
 * Advance a project run: run the FOCUSED file's current inner step through the SAME runners as a
 * single-file run (the runners read `row.file_id`, which is the focused file), open its review gate,
 * and persist. A thrown step fails the file (resumable); an already-analysed file auto-skips analyze
 * (AC3 parity). The boundary never saves — each proposal still awaits the agent's own accept gate.
 */
async function advanceProjectRun(
  deps: OrchestrationDeps,
  row: OrchestrationRunRow
): Promise<OrchestrationRunResult> {
  const state = rehydrateProject(row, await orderedProjectFileIds(deps, row));
  if (
    state.status !== "running" ||
    state.cursor === null ||
    state.inner.cursor === null
  ) {
    return projectResult(
      row.id,
      state,
      null,
      await queueIfProjectComplete(deps, state)
    );
  }
  const file = state.cursor;
  const step = state.inner.cursor;
  // AC3 parity with the single-file flow: never analyse a file twice.
  if (step === "analyze" && (await deps.isFileAnalyzed(file))) {
    const next = applyInner(state, { type: "step_skipped" });
    await deps.repo.updateRun(row.id, toProjectPatch(next));
    return projectResult(
      row.id,
      next,
      null,
      await queueIfProjectComplete(deps, next)
    );
  }
  try {
    const { payload, patch } = await deps.runners[step](row);
    const next = applyInner(state, { type: "step_proposed" });
    await deps.repo.updateRun(row.id, { ...patch, ...toProjectPatch(next) });
    return projectResult(row.id, next, { step, payload }, null);
  } catch {
    const next = applyInner(state, { type: "step_failed" });
    await deps.repo.updateRun(row.id, toProjectPatch(next));
    return projectResult(row.id, next, null, null);
  }
}

/**
 * Record that the focused file's current inner step was saved (its own agent gate fired) and advance.
 * When this completes the file's inner flow, the file is settled and the outer cursor moves to the
 * next file; when it was the last file, the whole run completes and surfaces the queue.
 */
async function completeProjectStep(
  deps: OrchestrationDeps,
  row: OrchestrationRunRow
): Promise<OrchestrationRunResult> {
  const state = rehydrateProject(row, await orderedProjectFileIds(deps, row));
  if (state.status !== "awaiting_review") {
    return projectResult(
      row.id,
      state,
      null,
      await queueIfProjectComplete(deps, state)
    );
  }
  const next = applyInner(state, { type: "step_accepted" });
  await deps.repo.updateRun(row.id, toProjectPatch(next));
  return projectResult(
    row.id,
    next,
    null,
    await queueIfProjectComplete(deps, next)
  );
}

/** Skip the focused file's current inner step and advance (settling the file if it was the last step). */
async function skipProjectStep(
  deps: OrchestrationDeps,
  row: OrchestrationRunRow
): Promise<OrchestrationRunResult> {
  const state = rehydrateProject(row, await orderedProjectFileIds(deps, row));
  const next = applyInner(state, { type: "step_skipped" });
  await deps.repo.updateRun(row.id, toProjectPatch(next));
  return projectResult(
    row.id,
    next,
    null,
    await queueIfProjectComplete(deps, next)
  );
}

/** Resume a failed project run: re-open exactly the failed file with a fresh inner run; prior files
 * stay settled (AC4). The caller then calls `advanceRun`. */
async function resumeProjectRun(
  deps: OrchestrationDeps,
  row: OrchestrationRunRow
): Promise<OrchestrationRunResult> {
  const state = rehydrateProject(row, await orderedProjectFileIds(deps, row));
  const next = reduceProject(state, { type: "resume" });
  await deps.repo.updateRun(row.id, toProjectPatch(next));
  return projectResult(row.id, next, null, null);
}

/** Read a project run's current position (and, when complete, the queue). No side effects. */
async function getProjectRun(
  deps: OrchestrationDeps,
  row: OrchestrationRunRow
): Promise<OrchestrationRunResult> {
  const state = rehydrateProject(row, await orderedProjectFileIds(deps, row));
  return projectResult(
    row.id,
    state,
    null,
    await queueIfProjectComplete(deps, state)
  );
}

// --- Production dependencies (compose the real entry points; RLS-scoped under the caller). ---

/**
 * Build the production step runners. Each is a thin adapter over an EXISTING agent entry point — no
 * prompt, no reasoning (AC1). Any glue (which record to review, the interview title) is DB wiring,
 * not model logic, and lives here behind the injected interface so the pure boundary stays clean.
 */
export async function defaultDeps(userId: string): Promise<OrchestrationDeps> {
  const supabase = await createClient();

  const repo: OrchestrationRepository = {
    async createRun(row) {
      const { data, error } = await supabase
        .from("orchestration_runs")
        .insert(row)
        .select("id")
        .single();
      if (error) throw new OrchestrationError(error.message);
      return { id: data.id as string };
    },
    async getRun(id) {
      const { data } = await supabase
        .from("orchestration_runs")
        .select(
          "id, user_id, file_id, project_id, interview_session_id, status, steps, coverage, cursor, failure_step, created_at, updated_at"
        )
        .eq("id", id)
        .maybeSingle();
      return (data as OrchestrationRunRow | null) ?? null;
    },
    async updateRun(id, patch) {
      const { error } = await supabase
        .from("orchestration_runs")
        .update(patch)
        .eq("id", id);
      if (error) throw new OrchestrationError(error.message);
    },
  };

  /** The decision records the propose step linked to this file, newest first (for the review step). */
  async function linkedRecordIds(fileId: string): Promise<string[]> {
    const { data } = await supabase
      .from("evidence_links")
      .select("decision_record_id, created_at")
      .eq("file_id", fileId)
      .not("decision_record_id", "is", null)
      .order("created_at", { ascending: false });
    return ((data ?? []) as { decision_record_id: string | null }[])
      .map((r) => r.decision_record_id)
      .filter((id): id is string => id !== null);
  }

  /**
   * The project the propose step's approved save created for this file, newest first (null if the
   * user approved records without a project, or skipped propose). Found by the project id on the
   * newest decision record linked to the file — the same evidence_links wiring `linkedRecordIds`
   * reads — so the orchestrator observes the created project without a new save path.
   */
  async function projectForFile(fileId: string): Promise<string | null> {
    const recordIds = await linkedRecordIds(fileId);
    if (recordIds.length === 0) return null;
    const { data } = await supabase
      .from("decision_records")
      .select("project_id, created_at")
      .in("id", recordIds)
      .not("project_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1);
    const row = ((data ?? []) as { project_id: string | null }[])[0];
    return row?.project_id ?? null;
  }

  /** The file's name, used as a single-file interview's title. */
  async function fileName(fileId: string): Promise<string> {
    const { data } = await supabase
      .from("files")
      .select("file_name")
      .eq("id", fileId)
      .maybeSingle();
    return (
      (data as { file_name: string } | null)?.file_name ?? "Uploaded file"
    ).toString();
  }

  /**
   * The project's name, used as a PROJECT-scoped interview's title (QA F6). A project run's interview
   * is a timeline-anchored Decision-Point Interview that roams the WHOLE project's files, so titling it
   * with the one focused file's name made the header name a different file than the questions grounded
   * on (each question shows its own `grounding_citation.title`). The project name makes the header
   * honestly project-wide and consistent with the roaming questions.
   */
  async function projectName(projectId: string): Promise<string> {
    const { data } = await supabase
      .from("projects")
      .select("name")
      .eq("id", projectId)
      .maybeSingle();
    return (
      (data as { name: string } | null)?.name ?? "Your project"
    ).toString();
  }

  /**
   * The ids of a project's files, in upload order, for a project run (ADR-0035) — or `null` when the
   * project is not the signed-in user's, so the boundary refuses it (AC5). Ownership is confirmed by
   * a user-scoped read of the project row (RLS also enforces it); the file read is user-scoped too, so
   * only the owner's files are ever walked. An owned project with no files returns `[]`.
   */
  async function listProjectFiles(params: {
    userId: string;
    projectId: string;
  }): Promise<string[] | null> {
    const { data: project } = await supabase
      .from("projects")
      .select("id")
      .eq("id", params.projectId)
      .eq("user_id", params.userId)
      .maybeSingle();
    if (!project) return null;
    const { data } = await supabase
      .from("files")
      .select("id")
      .eq("project_id", params.projectId)
      .eq("user_id", params.userId)
      .order("created_at", { ascending: true });
    return ((data ?? []) as { id: string }[]).map((r) => r.id);
  }

  /** True once this file has an analysis status — used to auto-skip the analyze step (AC3). */
  async function fileAlreadyAnalyzed(fileId: string): Promise<boolean> {
    const { data } = await supabase
      .from("files")
      .select("analysis_status")
      .eq("id", fileId)
      .maybeSingle();
    return isAnalyzed(
      (data as { analysis_status: string | null } | null)?.analysis_status
    );
  }

  const runners: Record<StepKey, StepRunner> = {
    // Tag the file against the grounded reference set (ADR-0020). Reuses the existing File Analysis
    // pass — no new reasoning (AC2); its own clarification/HITL gate (saveFileAnalysis) is the save.
    // Running analyze first means the tags that feed the terminal map exist (AC4). An already-tagged
    // file never reaches this runner — advanceRun auto-skips it (AC3).
    analyze: async (run) => ({
      payload: await analyzeFile(requireFileId(run)),
    }),

    // Compare the new file against existing evidence (no write — flags saved only on the user's
    // explicit reconciliation decision).
    reconcile: async (run) => ({
      payload: await reconcileFile(requireFileId(run)),
    }),

    // Propose a project + evidence records from the file (no write — persisted only on approve).
    // The created project id is captured later, when the user accepts this step's save
    // (`projectLinkOnAccept`), so the interview step can anchor to it.
    propose: async (run) => {
      const proposal = await proposeFromFile(requireFileId(run));
      return { payload: proposal };
    },

    // Start the interview sub-FSM. Timeline-anchored when a project is linked, else the plain loop.
    // A project-scoped interview roams the whole project's files, so it is titled with the PROJECT
    // name (not the one focused file) — otherwise the header named a different file than the questions
    // grounded on (QA F6). A single-file interview keeps the file name. The whole interview runs
    // through its OWN actions + HITL gate; this only opens it and links the session.
    interview: async (run) => {
      const ideps = await interviewDeps(userId);
      const result = run.project_id
        ? await startTimelineInterview(ideps, {
            userId,
            title: await projectName(run.project_id),
            projectId: run.project_id,
          })
        : await startInterview(ideps, {
            userId,
            title: await fileName(requireFileId(run)),
          });
      return {
        payload: result,
        patch: { interview_session_id: result.sessionId },
      };
    },

    // Review the first record the propose step created from this file. The reviewer runs its own
    // bounded pass; flags are persisted only on the user's acceptReview (its HITL gate).
    review: async (run) => {
      const recordIds = await linkedRecordIds(requireFileId(run));
      const recordId = recordIds[0];
      if (!recordId) {
        throw new OrchestrationError("no record to review for this file");
      }
      const rdeps = await reviewerDeps(userId);
      return { payload: await startReview(rdeps, { userId, recordId }) };
    },
  };

  return {
    runners,
    loadQueue: async () => buildQueue(await collectSignals(supabase, userId)),
    resolveProjectId: projectForFile,
    isFileAnalyzed: fileAlreadyAnalyzed,
    listProjectFiles,
    repo,
  };
}
