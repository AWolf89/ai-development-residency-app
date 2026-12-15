// Boundary tests for the thin orchestration layer (ADR-0026): the server-only wiring that drives the
// pure router (machine.ts) by SEQUENCING the existing per-agent PROPOSE entry points — against a
// fake repo and fake runners (no network, no DB). The load-bearing assertions are the composition
// contract: the orchestrator has no save capability in its deps at all, so it cannot persist
// evidence (AC1/AC2 — each agent's own accept-only gate stays the only save path); a failing step
// is resumable with prior steps intact (AC4); and position rehydrates from the persisted row.
// Run: NODE_OPTIONS=--conditions=react-server tsx tests/orchestrator/mock-orchestrator.test.mts
import assert from "node:assert/strict";
import {
  startRun,
  advanceRun,
  completeStep,
  skipStep,
  skipFile,
  resumeRun,
  getRun,
  rehydrate,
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

/** Build deps whose runners are pure propose stubs. None can save — there is no save in the deps. */
function fakeDeps(
  overrides?: Partial<Record<StepKey, StepRunner>>,
  opts?: {
    resolveProjectId?: (fileId: string) => Promise<string | null>;
    isFileAnalyzed?: (fileId: string) => Promise<boolean>;
    listProjectFiles?: (params: {
      userId: string;
      projectId: string;
    }) => Promise<string[] | null>;
  }
) {
  const { repo, rows } = fakeRepo();
  const calls: StepKey[] = [];
  let queueLoads = 0;
  const makeRunner =
    (step: StepKey): StepRunner =>
    async () => {
      calls.push(step);
      return { payload: { step, proposed: true } };
    };
  const runners = Object.fromEntries(
    STEP_ORDER.map((s) => [s, overrides?.[s] ?? makeRunner(s)])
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
    // By default the propose step created no project, so the interview stays the plain loop.
    resolveProjectId: opts?.resolveProjectId ?? (async () => null),
    // By default the anchored file is not yet analysed, so the analyze step runs normally.
    isFileAnalyzed: opts?.isFileAnalyzed ?? (async () => false),
    // Single-file runs never enumerate a project; a stub keeps the dep shape complete. A project-run
    // test overrides this to return the files to fan out over (or null for a not-owned project).
    listProjectFiles: opts?.listProjectFiles ?? (async () => null),
    repo,
  };
  return { deps, rows, calls, queueLoads: () => queueLoads };
}

/** Run one step to done: advance (propose) then completeStep (the agent's save already fired). */
async function stepThrough(deps: OrchestrationDeps, runId: string) {
  await advanceRun(deps, { runId, userId: USER });
  return completeStep(deps, { runId, userId: USER });
}

// 1. startRun creates a running row at the first step and runs no agent.
{
  const { deps, rows, calls } = fakeDeps();
  const { runId, state } = await startRun(deps, { userId: USER, fileId: "f1" });
  ok(state.status === "running", "start → running");
  ok(state.cursor === STEP_ORDER[0], "cursor at the first step (analyze)");
  ok(state.cursor === "analyze", "the first step is analyze (AC1, card 57)");
  ok(calls.length === 0, "no agent is called on start");
  ok(rows.get(runId)?.file_id === "f1", "the run is anchored to the file");
  // card 58 (ADR-0035): a single-file run keeps file_id, has no project anchor, and carries an empty
  // per-file coverage ledger — the project-anchored shape is additive and does not disturb it (AC2).
  ok(
    rows.get(runId)?.project_id === null,
    "a single-file run has no project anchor"
  );
  const cov = rows.get(runId)?.coverage;
  ok(
    cov !== undefined && Object.keys(cov).length === 0,
    "a single-file run starts with an empty coverage ledger"
  );
}

// 2. advanceRun calls ONLY the cursor step's propose runner and opens the review gate.
{
  const { deps, calls } = fakeDeps();
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  const { state, proposal } = await advanceRun(deps, { runId, userId: USER });
  ok(
    calls.length === 1 && calls[0] === "analyze",
    "only the analyze runner ran (the first step)"
  );
  ok(
    state.status === "awaiting_review",
    "advance → awaiting_review (the review gate)"
  );
  ok(
    state.steps.analyze === "awaiting_review",
    "the step is marked awaiting_review"
  );
  ok(
    proposal?.step === "analyze",
    "the agent's proposal is handed back for the user to review"
  );
}

// 3. the whole flow runs reconcile→propose→interview→review→complete; the orchestrator saves nothing.
{
  const { deps, calls, queueLoads } = fakeDeps();
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  let result;
  for (let i = 0; i < STEP_ORDER.length; i++) {
    result = await stepThrough(deps, runId);
  }
  ok(
    JSON.stringify(calls) === JSON.stringify([...STEP_ORDER]),
    "each agent proposed exactly once, in order"
  );
  ok(
    result!.state.status === "complete",
    "the flow completes after the last step"
  );
  ok(
    result!.queue?.length === 1,
    "the Investigation Queue is surfaced on completion"
  );
  ok(queueLoads() === 1, "the queue is read only once, only on completion");
}

// 4. a run already awaiting_review is not advanced again (the gate is idempotent).
{
  const { deps, calls } = fakeDeps();
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  await advanceRun(deps, { runId, userId: USER });
  const again = await advanceRun(deps, { runId, userId: USER });
  ok(
    calls.length === 1,
    "the runner is not called a second time while awaiting review"
  );
  ok(again.proposal === null, "no new proposal is produced");
}

// 5. a failing step is marked failed, leaves prior saves intact, and persists the failure (AC4).
{
  const { deps, rows } = fakeDeps({
    propose: async () => {
      throw new Error("model timeout");
    },
  });
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  await stepThrough(deps, runId); // analyze → done
  await stepThrough(deps, runId); // reconcile → done
  const failed = await advanceRun(deps, { runId, userId: USER }); // propose throws
  ok(failed.state.status === "failed", "a throwing step → failed");
  ok(
    failed.state.failureStep === "propose",
    "the failed step is recorded for resume"
  );
  ok(
    failed.state.steps.reconcile === "done",
    "the prior step's save is untouched"
  );
  ok(
    rows.get(runId)?.status === "failed",
    "the failure is persisted (survives a reload)"
  );
}

// 6. resume re-opens the failed step and the retry runs to the gate.
{
  let attempts = 0;
  const { deps } = fakeDeps({
    propose: async () => {
      attempts++;
      if (attempts === 1) throw new Error("transient");
      return { payload: { ok: true } };
    },
  });
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  await stepThrough(deps, runId); // analyze done
  await stepThrough(deps, runId); // reconcile done
  await advanceRun(deps, { runId, userId: USER }); // propose fails
  const resumed = await resumeRun(deps, { runId, userId: USER });
  ok(
    resumed.state.status === "running" && resumed.state.cursor === "propose",
    "resume re-opens the step"
  );
  const retried = await advanceRun(deps, { runId, userId: USER });
  ok(
    retried.state.status === "awaiting_review",
    "the retry reaches the review gate"
  );
  ok(attempts === 2, "the step was retried exactly once");
}

// 7. explicitly skipping analyze records it skipped and continues to reconcile (AC5, card 57 BDD).
{
  const { deps, calls } = fakeDeps();
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  const skipped = await skipStep(deps, { runId, userId: USER });
  ok(
    skipped.state.steps.analyze === "skipped",
    "the analyze step is recorded as skipped"
  );
  ok(
    skipped.state.cursor === "reconcile",
    "the flow continues to reconcile after an explicit skip"
  );
  ok(
    !calls.includes("analyze"),
    "the analyze runner never ran on an explicit skip"
  );
}

// 8. state rehydrates exactly from the persisted row (durable position).
{
  const { deps, rows } = fakeDeps();
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  await stepThrough(deps, runId); // analyze done, cursor at reconcile
  const state = rehydrate(rows.get(runId)!);
  ok(
    state.cursor === "reconcile" &&
      state.steps.analyze === "done" &&
      state.steps.reconcile === "pending",
    "rehydrate rebuilds the exact position from the row"
  );
  const read = await getRun(deps, { runId, userId: USER });
  ok(
    JSON.stringify(read.state) === JSON.stringify(state),
    "getRun returns the same position"
  );
}

// 9. a run owned by another user is refused (fails closed; RLS is the real guard — AC5).
{
  const { deps } = fakeDeps();
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  let threw = false;
  try {
    await advanceRun(deps, { runId, userId: OTHER });
  } catch {
    threw = true;
  }
  ok(threw, "another user's run is refused");
}

// 10. accepting the propose step captures the approved project id so the interview is timeline-anchored.
{
  const seenProjectIds: (string | null)[] = [];
  const { deps, rows } = fakeDeps(
    {
      // Record the project id the orchestrator hands the interview step (null = plain loop).
      interview: async (run) => {
        seenProjectIds.push(run.project_id);
        return {
          payload: { step: "interview", proposed: true },
          patch: { interview_session_id: "s-1" },
        };
      },
    },
    { resolveProjectId: async () => "proj-9" }
  );
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  await stepThrough(deps, runId); // analyze → done
  await stepThrough(deps, runId); // reconcile → done
  ok(
    rows.get(runId)?.project_id === null,
    "no project is linked before the propose step is accepted"
  );
  await stepThrough(deps, runId); // propose: advance then accept the HITL save
  ok(
    rows.get(runId)?.project_id === "proj-9",
    "accepting the propose step captures the approved project id on the run"
  );
  await advanceRun(deps, { runId, userId: USER }); // run the interview step's propose entry point
  ok(
    seenProjectIds[0] === "proj-9",
    "the interview step receives the anchored project id (timeline-anchored, ADR-0021)"
  );
}

// 11. accepting a step that created no project leaves project_id null (interview falls back to the plain loop).
{
  const seenProjectIds: (string | null)[] = [];
  const { deps, rows } = fakeDeps(
    {
      interview: async (run) => {
        seenProjectIds.push(run.project_id);
        return { payload: { step: "interview", proposed: true } };
      },
    },
    { resolveProjectId: async () => null }
  );
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  await stepThrough(deps, runId); // analyze → done
  await stepThrough(deps, runId); // reconcile → done
  await stepThrough(deps, runId); // propose accepted, but no project was created
  ok(
    rows.get(runId)?.project_id === null,
    "no project id is captured when the propose step created none"
  );
  await advanceRun(deps, { runId, userId: USER });
  ok(
    seenProjectIds[0] === null,
    "the interview step stays the plain loop with no project"
  );
}

// 12. an already-analysed file auto-skips the analyze step — never analysed twice (AC3, card 57).
{
  const { deps, calls, rows } = fakeDeps(undefined, {
    isFileAnalyzed: async () => true,
  });
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  const res = await advanceRun(deps, { runId, userId: USER });
  ok(
    res.state.steps.analyze === "skipped",
    "an already-analysed file marks analyze skipped (not re-run)"
  );
  ok(
    res.state.cursor === "reconcile" && res.state.status === "running",
    "the flow advances straight to reconcile"
  );
  ok(
    !calls.includes("analyze"),
    "the analyze runner never ran (no double-analysis)"
  );
  ok(
    rows.get(runId)?.steps.analyze === "skipped",
    "the auto-skip is persisted (survives a reload)"
  );
}

// 13. an analyze failure marks the step failed, is resumable, and no later step runs (card 57 BDD).
{
  const { deps, rows, calls } = fakeDeps({
    analyze: async () => {
      throw new Error("vision pass timed out");
    },
  });
  const { runId } = await startRun(deps, { userId: USER, fileId: "f1" });
  const failed = await advanceRun(deps, { runId, userId: USER }); // analyze throws
  ok(failed.state.status === "failed", "a throwing analyze step → failed");
  ok(
    failed.state.failureStep === "analyze",
    "the failed step is recorded as analyze for resume"
  );
  ok(
    failed.state.steps.reconcile === "pending" &&
      failed.state.steps.review === "pending",
    "no later step runs — the run stops at the failed analyze step"
  );
  ok(
    calls.length === 0,
    "no runner succeeded (reconcile and the rest never ran)"
  );
  ok(
    rows.get(runId)?.status === "failed",
    "the failure is persisted so the run resumes from analyze"
  );
}

// 14. a PROJECT run (ADR-0035) enumerates the project's files into the coverage ledger, focuses the
//     first, and runs no agent yet — the fan-out boundary the project wizard drives (card 61).
{
  const { deps, rows, calls } = fakeDeps(undefined, {
    listProjectFiles: async () => ["f1", "f2"],
  });
  const { runId, state, project } = await startRun(deps, {
    userId: USER,
    projectId: "proj-1",
  });
  ok(project !== undefined, "a project run returns the outer project state");
  ok(
    project?.files.join(",") === "f1,f2",
    "the project's files are enumerated in walk order"
  );
  ok(project?.cursor === "f1", "the first file is in focus");
  ok(state.cursor === "analyze", "the focused file starts at analyze");
  ok(calls.length === 0, "no agent runs on a project start");
  const row = rows.get(runId);
  ok(
    row?.project_id === "proj-1" && row?.file_id === "f1",
    "the row anchors the project and focuses the first file"
  );
  ok(
    row !== undefined &&
      row.coverage.f1 === "pending" &&
      row.coverage.f2 === "pending",
    "the coverage ledger starts every file pending"
  );
}

// 15. skipFile (card 61, AC4) marks the whole focused file skipped and advances to the next; skipping
//     the last file completes the run and surfaces the queue. No agent ever runs.
{
  const { deps, rows, calls, queueLoads } = fakeDeps(undefined, {
    listProjectFiles: async () => ["f1", "f2"],
  });
  const { runId } = await startRun(deps, { userId: USER, projectId: "proj-1" });

  const afterFirst = await skipFile(deps, { runId, userId: USER });
  ok(
    afterFirst.project?.coverage.f1 === "skipped",
    "skipFile marks the focused file skipped"
  );
  ok(afterFirst.project?.cursor === "f2", "the next file comes into focus");
  ok(afterFirst.project?.status === "running", "the run keeps going");

  const afterSecond = await skipFile(deps, { runId, userId: USER });
  ok(
    afterSecond.project?.coverage.f2 === "skipped",
    "skipping the last file marks it skipped"
  );
  ok(
    afterSecond.project?.status === "complete",
    "skipping the last file completes the run"
  );
  ok(
    afterSecond.queue !== null,
    "the Investigation Queue surfaces on complete"
  );
  ok(calls.length === 0, "no agent ran across the skips (nothing saved)");
  ok(
    rows.get(runId)?.status === "complete",
    "the completion is persisted (resumes complete)"
  );
  ok(queueLoads() === 1, "the queue is read once, only on completion");
}

// 16. an empty project (no files) completes at once and starts no step — the project page guards this
//     before starting a run, but the boundary stays correct if one is created (card 61, AC5).
{
  const { deps, calls } = fakeDeps(undefined, {
    listProjectFiles: async () => [],
  });
  const { project } = await startRun(deps, {
    userId: USER,
    projectId: "proj-empty",
  });
  ok(
    project?.status === "complete",
    "an empty project run is complete immediately"
  );
  ok(project?.files.length === 0, "it walks no files");
  ok(calls.length === 0, "and runs no agent");
}

// 17. a project that is not the user's is refused (listProjectFiles → null), and skipFile rejects a
//     single-file run (there is no file-level skip without a project) — RLS parity in the core (AC5).
{
  const { deps } = fakeDeps(undefined, { listProjectFiles: async () => null });
  let refused = false;
  try {
    await startRun(deps, { userId: OTHER, projectId: "not-mine" });
  } catch {
    refused = true;
  }
  ok(refused, "startRun refuses a project that is not the user's");

  const single = fakeDeps();
  const { runId } = await startRun(single.deps, { userId: USER, fileId: "f1" });
  let rejected = false;
  try {
    await skipFile(single.deps, { runId, userId: USER });
  } catch {
    rejected = true;
  }
  ok(rejected, "skipFile rejects a single-file run (no file-level skip)");
}

console.log(`\n${pass} checks passed`);
