/**
 * The pure OUTER per-file cursor for a project run (ADR-0035, card 59) — a `reduce(state, event)`
 * layer wrapped AROUND the existing inner step FSM (machine.ts), with no side effects and no agent
 * data. Where the inner FSM walks the fixed `STEP_ORDER` for ONE file, this outer cursor walks a
 * project's files in order, holding the focused file's inner state and recording each file's outcome
 * in the per-file `coverage` ledger (the `CoverageLedger` card 58 landed on the row).
 *
 * The composition invariants it pins, unit-tested to 100% with canned inputs (Humble Object / DI,
 * CLAUDE.md §3):
 *
 *   - Bounded, forward-only fan-out (AC1): the cursor only ever moves to a later still-`pending`
 *     file, so a run is bounded by the file count — no event can loop it (R1 §3.5, as a finite
 *     sequence over one jsonb column). `complete` is reached ONLY when no `pending` file remains.
 *   - Resume after a failed file (AC2): `file_failed` records the position and leaves every prior
 *     file's `done`/`skipped` status untouched; `resume` re-opens exactly that file with a fresh
 *     inner run, prior saves intact.
 *   - Additive mid-run growth (AC3): `file_added` inserts one `pending` entry and changes nothing
 *     else — never another file's status, the cursor, or the inner state.
 *   - Pure & total (AC4): no I/O; any (state, event) pair that is not an allowed transition returns
 *     the same state unchanged (mirrors machine.ts / interview/machine.ts) — invalid events are
 *     ignored, never thrown. `complete` is terminal: it ignores EVERY event.
 *
 * This introduces NO distributed-systems machinery (no bus/saga/outbox/CDC/LangGraph): the durable
 * state is this discriminated union, persisted alongside the inner ledger in one `orchestration_runs`
 * row (CLAUDE.md §2.1, matrix R2 rows stay DORMANT). The server boundary that drives the inner step
 * runners and feeds results back as events is card 60 — this module performs no work itself.
 */
import { createRun, reduce as reduceInner } from "./machine";
import type {
  CoverageLedger,
  CoverageStatus,
  OrchestrationEvent,
  OrchestrationState,
} from "./types";

/**
 * The project run's overall position. `awaiting_review` and `failed` both wait for the user, exactly
 * as at the inner level: `awaiting_review` mirrors the focused file's inner HITL pause; `failed`
 * means the focused file's step threw and the run is resumable from it.
 */
export type ProjectRunStatus =
  | "running" // the focused file's inner step is advancing (ready to be proposed)
  | "awaiting_review" // the focused file's inner step is proposed, waiting for the user's HITL decision
  | "failed" // the focused file failed; resumable from `failureFile`
  | "complete"; // every file is done/skipped — surface the project map (Gap Check + Investigation Queue)

/**
 * The durable, rehydratable OUTER state (ADR-0035). It carries only position — the ordered file list,
 * the per-file ledger, the focused file, and that file's inner FSM — never agent data, so nothing is
 * duplicated (ADR-0026). A single-file run does not use this shape; it keeps the inner state directly.
 */
export type ProjectRunState = {
  status: ProjectRunStatus;
  /** The project's files, in the order they are walked. `file_added` appends to the end. */
  files: string[];
  /** The per-file ledger `{ [fileId]: CoverageStatus }` — the outer bookkeeping persisted as `coverage`. */
  coverage: CoverageLedger;
  /** The file in focus; `null` only when `complete` (no file left to walk). */
  cursor: string | null;
  /** The focused file's inner step FSM (machine.ts). A fresh run begins for each file. */
  inner: OrchestrationState;
  /** The file that failed, so `resume` knows which to re-open; `null` unless `failed`. */
  failureFile: string | null;
};

/**
 * The events the outer router consumes. `file_*` are the outer, file-level transitions the boundary
 * emits once it knows the focused file's fate; `inner_event` forwards one inner transition to the
 * focused file's step FSM (the boundary observes an agent's propose/save and feeds the result here).
 * A file reaching outer `done` is a deliberate `file_done` from the boundary, NOT inferred from the
 * inner FSM completing — the two levels stay explicitly separated.
 */
export type ProjectRunEvent =
  | { type: "file_done" } // the focused file's inner flow finished — mark it done, advance
  | { type: "file_skipped" } // the user skipped the focused file — mark it skipped, advance
  | { type: "file_failed" } // the focused file's step threw — mark it failed, resumable
  | { type: "file_added"; fileId: string } // a new file joined the project mid-run
  | { type: "resume" } // re-open the failed file for another attempt
  | { type: "inner_event"; event: OrchestrationEvent }; // drive the focused file's inner FSM

/**
 * Start a fresh project run over `fileIds` (in order). Every file is `pending`; the first is in
 * focus with a fresh inner run. An empty project has no file to walk, so the run is `complete` at
 * once (nothing uncovered remains — AC1).
 */
export function createProjectRun(fileIds: readonly string[]): ProjectRunState {
  const coverage = Object.fromEntries(
    fileIds.map((id) => [id, "pending"])
  ) as CoverageLedger;
  const files = [...fileIds];
  if (files.length === 0) {
    return {
      status: "complete",
      files,
      coverage,
      cursor: null,
      inner: createRun(),
      failureFile: null,
    };
  }
  return {
    status: "running",
    files,
    coverage,
    cursor: files[0],
    inner: createRun(),
    failureFile: null,
  };
}

/** True once the project run has reached its terminal `complete` state. */
export function isProjectComplete(state: ProjectRunState): boolean {
  return state.status === "complete";
}

/** Return the ledger with one file's status replaced (pure). */
function setFile(
  coverage: CoverageLedger,
  fileId: string,
  status: CoverageStatus
): CoverageLedger {
  return { ...coverage, [fileId]: status };
}

/** The next file after `from` in walk order whose coverage is still `pending`, or null if none. */
function nextPendingFile(
  files: string[],
  coverage: CoverageLedger,
  from: string
): string | null {
  for (let i = files.indexOf(from) + 1; i < files.length; i++) {
    if (coverage[files[i]] === "pending") return files[i];
  }
  return null;
}

/**
 * The focused file settled (`done`/`skipped`): record it, then move to the next pending file with a
 * fresh inner run, or `complete` the project when none remain. Prior files are never touched.
 */
function settleAndAdvance(
  state: ProjectRunState,
  cursor: string,
  status: Extract<CoverageStatus, "done" | "skipped">
): ProjectRunState {
  const coverage = setFile(state.coverage, cursor, status);
  const next = nextPendingFile(state.files, coverage, cursor);
  if (next === null) {
    return {
      ...state,
      status: "complete",
      coverage,
      cursor: null,
      failureFile: null,
    };
  }
  return {
    ...state,
    status: "running",
    coverage,
    cursor: next,
    inner: createRun(),
    failureFile: null,
  };
}

/**
 * The pure outer transition function. Any (state, event) pair that is not an allowed transition
 * returns the same state unchanged (mirrors machine.ts). `complete` is terminal — it ignores every
 * event, `file_added` included.
 */
export function reduceProject(
  state: ProjectRunState,
  event: ProjectRunEvent
): ProjectRunState {
  // Terminal: a completed run ignores everything (AC4).
  if (state.status === "complete") return state;

  // Additive growth is allowed in any non-terminal state and changes nothing but the new entry
  // (AC3). A file already in the run is ignored, so the event stays idempotent.
  if (event.type === "file_added") {
    if (state.files.includes(event.fileId)) return state;
    return {
      ...state,
      files: [...state.files, event.fileId],
      coverage: setFile(state.coverage, event.fileId, "pending"),
    };
  }

  // Resume re-opens exactly the failed file with a fresh inner run; prior files stay settled (AC2).
  if (state.status === "failed") {
    if (event.type === "resume" && state.failureFile !== null) {
      return {
        ...state,
        status: "running",
        coverage: setFile(state.coverage, state.failureFile, "pending"),
        cursor: state.failureFile,
        inner: createRun(),
        failureFile: null,
      };
    }
    return state; // any other event while failed is ignored (must resume first)
  }

  // Remaining states are running / awaiting_review, both with a focused file.
  if (state.cursor === null) return state;
  const cursor = state.cursor;

  switch (event.type) {
    case "file_done":
      return settleAndAdvance(state, cursor, "done");
    case "file_skipped":
      return settleAndAdvance(state, cursor, "skipped");
    case "file_failed":
      return {
        ...state,
        status: "failed",
        coverage: setFile(state.coverage, cursor, "failed"),
        failureFile: cursor,
      };
    case "inner_event": {
      // Forward one transition to the focused file's inner FSM and mirror its live position. The
      // file's outer fate (done/failed) still arrives as an explicit file_* event, never inferred
      // here — so a completed/failed inner leaves the outer status `running` for the boundary to
      // resolve; only the inner HITL pause is surfaced upward as `awaiting_review`.
      const inner = reduceInner(state.inner, event.event);
      const status: ProjectRunStatus =
        inner.status === "awaiting_review" ? "awaiting_review" : "running";
      return { ...state, inner, status };
    }
    default:
      return state; // e.g. resume while running — ignored
  }
}
