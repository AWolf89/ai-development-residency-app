// Boundary tests for the PROJECT fan-out (ADR-0035, card 60): the server-only wiring that drives the
// pure OUTER cursor (cursor.ts) over a project's files, reusing the SAME per-file inner runners one
// file at a time — against a fake repo and fake runners (no network, no DB). The load-bearing
// assertions are the card's ACs: starting a project run seeds every file pending (AC1); each file is
// walked by the existing runners and the orchestrator saves nothing (AC2); coverage advances and the
// run completes when all files are covered (AC3); a failed file is resumable with prior files intact
// (AC4); another user's project — and another user's run — is refused (AC5). Position round-trips
// through the persisted row, so a project run survives a reload.
// Run: NODE_OPTIONS=--conditions=react-server tsx tests/orchestrator/mock-project-orchestrator.test.mts
import assert from "node:assert/strict";
import {
  startRun,
  advanceRun,
  completeStep,
  skipStep,
  resumeRun,
  getRun,
  type OrchestrationDeps,
  type OrchestrationRepository,
  type StepRunner,
} from "../../src/lib/orchestrator/orchestrator";
import type { OrchestrationRunRow } from "../../src/lib/orchestrator/queries";
import { STEP_ORDER, type StepKey } from "../../src/lib/orchestrator/types";

let pass = 0;
const ok = (c: boolean, m: string) => {
  assert.ok(c, m);
  console.log("ok  ", m);
  pass++;
};

const USER = "user-1";
const OTHER = "user-2";

/** An in-memory repository that records every write, so the test can inspect persisted position. */
function fakeRepo() {
  const rows = new Map<string, OrchestrationRunRow>();
  let seq = 0;
  const repo: OrchestrationRepository = {
    async createRun(row) {
      const id = `run-${++seq}`;
      const now = new Date().toISOString();
      rows.set(id, { id, created_at: now, updated_at: now, ...row });
      return { id };
    },
    async getRun(id) {
      return rows.get(id) ?? null;
    },
    async updateRun(id, patch) {
      const existing = rows.get(id);
      if (existing) rows.set(id, { ...existing, ...patch });
    },
  };
  return { repo, rows };
}

/**
 * Build deps for a project run. The runners are pure propose stubs that record the step AND the
 * focused file they were handed (`run.file_id`), so the test can prove each file is walked by the
 * SAME runners, one file at a time. There is NO save in the deps — a file can only become `done` by
 * `completeStep` (the agent's own gate), never by the orchestrator (AC2).
 */
function fakeProjectDeps(opts?: {
  files?: Record<string, string[]>; // projectId -> owned file ids
  overrides?: Partial<Record<StepKey, StepRunner>>;
  isFileAnalyzed?: (fileId: string) => Promise<boolean>;
}) {
  const { repo, rows } = fakeRepo();
  const owned = opts?.files ?? {};
  const calls: { step: StepKey; file: string | null }[] = [];
  let queueLoads = 0;
  const makeRunner =
    (step: StepKey): StepRunner =>
    async (run) => {
      calls.push({ step, file: run.file_id });
      return { payload: { step, file: run.file_id, proposed: true } };
    };
  const runners = Object.fromEntries(
    STEP_ORDER.map((s) => [s, opts?.overrides?.[s] ?? makeRunner(s)])
  ) as Record<StepKey, StepRunner>;
  const deps: OrchestrationDeps = {
    runners,
    loadQueue: async () => {
      queueLoads++;
      return [
        {
          id: "unreviewed_file:f1",
          kind: "unreviewed_file",
          title: "x",
          detail: "y",
          subjectLabel: "z",
          action: { label: "Open", href: "/dashboard" },
          priority: 60,
        },
      ];
    },
    resolveProjectId: async () => null,
    isFileAnalyzed: opts?.isFileAnalyzed ?? (async () => false),
    // The project is the user's own only when it is in `owned`; another user's project → null (AC5).
    listProjectFiles: async ({ userId, projectId }) =>
      userId === USER && projectId in owned ? owned[projectId] : null,
    repo,
  };
  return { deps, rows, calls, queueLoads: () => queueLoads };
}

/** Advance (propose) then completeStep (the agent's save already fired) for the focused file's step. */
async function stepThrough(deps: OrchestrationDeps, runId: string) {
  await advanceRun(deps, { runId, userId: USER });
  return completeStep(deps, { runId, userId: USER });
}

/** Walk the whole focused file through its five inner steps (each via propose → accept). */
async function walkFile(deps: OrchestrationDeps, runId: string) {
  let result;
  for (let i = 0; i < STEP_ORDER.length; i++) {
    result = await stepThrough(deps, runId);
  }
  return result!;
}

// 1. AC1 — starting a project run seeds every file pending and focuses the first at analyze.
{
  const { deps, rows, calls } = fakeProjectDeps({
    files: { "proj-1": ["A", "B", "C"] },
  });
  const { runId, state, project } = await startRun(deps, {
    userId: USER,
    projectId: "proj-1",
  });
  ok(project !== undefined, "a project run returns the outer project state");
  ok(
    project!.coverage.A === "pending" &&
      project!.coverage.B === "pending" &&
      project!.coverage.C === "pending",
    "every project file is seeded pending (AC1)"
  );
  ok(project!.cursor === "A", "the first file is in focus");
  ok(
    state.status === "running" && state.cursor === "analyze",
    "the focused file begins at its analyze step"
  );
  ok(calls.length === 0, "no agent is called on start");
  const row = rows.get(runId)!;
  ok(
    row.project_id === "proj-1" && row.file_id === "A",
    "the run is anchored to the project with the first file in focus (row)"
  );
  ok(
    Object.keys(row.coverage).length === 3,
    "the per-file coverage ledger is persisted on the row"
  );
}

// 2. AC2 — advancing calls ONLY the focused file's runner, and the orchestrator saves nothing.
{
  const { deps, calls } = fakeProjectDeps({ files: { p: ["A", "B"] } });
  const { runId } = await startRun(deps, { userId: USER, projectId: "p" });
  const { state, proposal } = await advanceRun(deps, { runId, userId: USER });
  ok(
    calls.length === 1 && calls[0].step === "analyze" && calls[0].file === "A",
    "only file A's analyze runner ran (the focused file's first step)"
  );
  ok(
    state.status === "awaiting_review" &&
      state.steps.analyze === "awaiting_review",
    "the step opens the review gate — the agent's save is still pending"
  );
  ok(proposal?.step === "analyze", "the proposal is handed back for review");
}

// 3. AC2/AC3 — each file is walked in turn by the SAME runners; coverage advances file by file.
{
  const { deps, rows, calls } = fakeProjectDeps({ files: { p: ["A", "B"] } });
  const { runId } = await startRun(deps, { userId: USER, projectId: "p" });

  const afterA = await walkFile(deps, runId); // file A through all five steps
  ok(
    rows.get(runId)!.coverage.A === "done",
    "file A is marked done once its inner flow finishes (AC3)"
  );
  ok(
    afterA.project!.cursor === "B" && afterA.state.cursor === "analyze",
    "the outer cursor advances to file B with a fresh inner run"
  );
  ok(
    calls.slice(0, STEP_ORDER.length).every((c) => c.file === "A"),
    "every runner for the first leg saw file A (one file at a time, AC2)"
  );

  const afterB = await walkFile(deps, runId); // file B through all five steps
  ok(
    calls.slice(STEP_ORDER.length).every((c) => c.file === "B"),
    "every runner for the second leg saw file B"
  );
  ok(
    afterB.project!.status === "complete" &&
      afterB.project!.coverage.B === "done",
    "the run completes when all files are covered (AC3)"
  );
  ok(
    afterB.queue?.length === 1,
    "the Investigation Queue is surfaced on project completion"
  );
}

// 4. order — the full propose sequence per file is analyze→reconcile→propose→interview→review.
{
  const { deps, calls } = fakeProjectDeps({ files: { p: ["A"] } });
  const { runId } = await startRun(deps, { userId: USER, projectId: "p" });
  await walkFile(deps, runId);
  ok(
    JSON.stringify(calls.map((c) => c.step)) ===
      JSON.stringify([...STEP_ORDER]),
    "the focused file runs every existing step once, in order (reused runners)"
  );
}

// 5. AC4 — a file whose step throws fails that file; prior files stay done; it is resumable.
{
  let attempts = 0;
  const { deps, rows } = fakeProjectDeps({
    files: { p: ["A", "B"] },
    overrides: {
      propose: async (run) => {
        if (run.file_id === "B") {
          attempts++;
          if (attempts === 1) throw new Error("model timeout on B");
        }
        return { payload: { ok: true } };
      },
    },
  });
  const { runId } = await startRun(deps, { userId: USER, projectId: "p" });
  await walkFile(deps, runId); // A done
  await stepThrough(deps, runId); // B analyze done
  await stepThrough(deps, runId); // B reconcile done
  const failed = await advanceRun(deps, { runId, userId: USER }); // B propose throws
  ok(failed.project!.status === "failed", "the focused file fails the run");
  ok(
    failed.project!.failureFile === "B" &&
      failed.project!.coverage.B === "failed",
    "the failed file is recorded for resume"
  );
  ok(
    failed.project!.coverage.A === "done",
    "the prior file stays done (prior files intact, AC4)"
  );
  ok(
    rows.get(runId)!.status === "failed",
    "the failure is persisted (survives a reload)"
  );

  const resumed = await resumeRun(deps, { runId, userId: USER });
  ok(
    resumed.project!.status === "running" &&
      resumed.project!.cursor === "B" &&
      resumed.project!.coverage.B === "pending",
    "resume re-opens exactly the failed file with a fresh inner run"
  );
  ok(
    resumed.state.cursor === "analyze",
    "the re-opened file restarts at analyze"
  );
  ok(
    resumed.project!.coverage.A === "done",
    "resume leaves the prior file's coverage untouched (AC4)"
  );

  const done = await walkFile(deps, runId); // B now succeeds through all steps
  ok(
    done.project!.status === "complete" && done.project!.coverage.B === "done",
    "the retried file finishes and the run completes"
  );
  // Resume restarts the whole file from analyze (cursor.ts), so B's propose runs twice total: the
  // first throws, the retry succeeds. Prior files are never re-walked — only the failed one.
  ok(
    attempts === 2,
    "file B's propose threw once, then succeeded on the retry"
  );
}

// 6. AC5 — a project the user does not own is refused at start (no run is created).
{
  const { deps, rows } = fakeProjectDeps({ files: { "proj-x": ["A"] } });
  let threw = false;
  try {
    // OTHER does not own proj-x (listProjectFiles returns null for a non-owner).
    await startRun(deps, { userId: OTHER, projectId: "proj-x" });
  } catch {
    threw = true;
  }
  ok(threw, "starting a run on another user's project is refused (AC5)");
  ok(rows.size === 0, "no orchestration run is created for a refused project");
}

// 7. AC5 — another user cannot advance an existing project run (fails closed; RLS is the real guard).
{
  const { deps } = fakeProjectDeps({ files: { p: ["A"] } });
  const { runId } = await startRun(deps, { userId: USER, projectId: "p" });
  let threw = false;
  try {
    await advanceRun(deps, { runId, userId: OTHER });
  } catch {
    threw = true;
  }
  ok(threw, "another user's project run is refused on advance (AC5)");
}

// 8. an owned project with no files completes at once (none remain to walk).
{
  const { deps, rows } = fakeProjectDeps({ files: { empty: [] } });
  const { runId, project, queue } = await startRun(deps, {
    userId: USER,
    projectId: "empty",
  });
  ok(
    project!.status === "complete" && project!.cursor === null,
    "an empty project run is complete at once"
  );
  ok(queue?.length === 1, "the queue is surfaced for a complete empty project");
  ok(
    rows.get(runId)!.file_id === null,
    "an empty project run has no focused file (row.file_id null)"
  );
}

// 9. position round-trips through the persisted row — a project run survives a reload.
{
  const { deps, rows } = fakeProjectDeps({ files: { p: ["A", "B"] } });
  const { runId } = await startRun(deps, { userId: USER, projectId: "p" });
  await stepThrough(deps, runId); // A analyze done, cursor at reconcile
  const read = await getRun(deps, { runId, userId: USER });
  ok(
    read.project!.cursor === "A" &&
      read.project!.coverage.A === "pending" &&
      read.state.cursor === "reconcile" &&
      read.state.steps.analyze === "done",
    "getRun rebuilds the exact outer + inner position from the row (durable)"
  );
  // The persisted row keeps the focused file and the per-file ledger side by side.
  const row = rows.get(runId)!;
  ok(
    row.file_id === "A" && row.cursor === "reconcile",
    "the row holds the focused file and its inner cursor together"
  );
}

// 10. AC3 parity — an already-analysed focused file auto-skips analyze (never analysed twice).
{
  const { deps, calls } = fakeProjectDeps({
    files: { p: ["A"] },
    isFileAnalyzed: async () => true,
  });
  const { runId } = await startRun(deps, { userId: USER, projectId: "p" });
  const res = await advanceRun(deps, { runId, userId: USER });
  ok(
    res.state.steps.analyze === "skipped" && res.state.cursor === "reconcile",
    "an already-analysed file marks analyze skipped and advances to reconcile"
  );
  ok(
    !calls.some((c) => c.step === "analyze"),
    "the analyze runner never ran (no double-analysis)"
  );
}

// 11. skip — skipping the focused file's current step advances it within that file.
{
  const { deps } = fakeProjectDeps({ files: { p: ["A"] } });
  const { runId } = await startRun(deps, { userId: USER, projectId: "p" });
  const skipped = await skipStep(deps, { runId, userId: USER });
  ok(
    skipped.state.steps.analyze === "skipped" &&
      skipped.state.cursor === "reconcile",
    "skipping advances within the focused file (the file is not yet settled)"
  );
  ok(
    skipped.project!.coverage.A === "pending",
    "the focused file stays pending while its inner steps are still being walked"
  );
}

// 12. QA F2 (card #64) — the persisted `coverage` is a jsonb column and Postgres does NOT preserve
//     JSON key insertion order. When the stored ledger's keys come back in a DIFFERENT order from the
//     walk order and the focus has advanced mid-list, the run must still walk EVERY file and complete
//     only when none remain. Before the fix, `rehydrateProject` rebuilt the walk list from
//     `Object.keys(coverage)`, so the forward-only outer cursor skipped the files ordered before the
//     focus and `settleAndAdvance` completed early with files never walked.
{
  const { deps, rows, calls } = fakeProjectDeps({
    files: { p: ["A", "B", "C"] }, // listProjectFiles returns the TRUE walk order (created_at asc)
  });
  const { runId } = await startRun(deps, { userId: USER, projectId: "p" });

  // Simulate Postgres jsonb reordering: rewrite the stored coverage with its keys in a scrambled
  // order (e.g. "C","A","B") while keeping each file's status. The row's file_id (focus) stays "A".
  const stored = rows.get(runId)!;
  const scrambled = {
    C: stored.coverage.C,
    A: stored.coverage.A,
    B: stored.coverage.B,
  };
  rows.set(runId, { ...stored, coverage: scrambled });

  // Walk all three files end to end. With the bug, this skipped C (focus A → B → complete).
  await walkFile(deps, runId); // A
  const afterB = await walkFile(deps, runId); // B
  ok(
    afterB.project!.status === "running" && afterB.project!.cursor === "C",
    "after B the run is still running and advances to C (not completed early despite jsonb reorder)"
  );
  const afterC = await walkFile(deps, runId); // C

  const walkedFiles = new Set(calls.map((c) => c.file));
  ok(
    walkedFiles.has("A") && walkedFiles.has("B") && walkedFiles.has("C"),
    "every project file is walked despite the scrambled jsonb key order (QA F2)"
  );
  ok(
    afterC.project!.status === "complete" &&
      afterC.project!.coverage.A === "done" &&
      afterC.project!.coverage.B === "done" &&
      afterC.project!.coverage.C === "done",
    "the run completes only when all files are done — none skipped (QA F2)"
  );
}

// 13. QA F2 — a RELOADED project run rebuilds its walk order from the files table, not jsonb keys, so
//     the displayed "N files walked" / per-file rail order is stable regardless of ledger key order.
{
  const { deps, rows } = fakeProjectDeps({ files: { p: ["A", "B", "C"] } });
  const { runId } = await startRun(deps, { userId: USER, projectId: "p" });
  const stored = rows.get(runId)!;
  // jsonb returns the keys in a different order than they were inserted.
  rows.set(runId, {
    ...stored,
    coverage: { C: "pending", B: "pending", A: "pending" },
  });
  const read = await getRun(deps, { runId, userId: USER });
  ok(
    JSON.stringify(read.project!.files) === JSON.stringify(["A", "B", "C"]),
    "getRun rebuilds the walk order from the files table (created_at asc), not jsonb keys (QA F2)"
  );
}

console.log(`\n${pass} checks passed`);
