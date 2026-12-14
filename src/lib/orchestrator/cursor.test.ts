import { describe, it, expect } from "vitest";
import {
  createProjectRun,
  reduceProject,
  isProjectComplete,
  type ProjectRunEvent,
  type ProjectRunState,
} from "./cursor";
import { createRun } from "./machine";
import { STEP_ORDER } from "./types";

/**
 * Pure tests for the OUTER per-file cursor (ADR-0035, card 59). No IO: every transition is a canned
 * (state, event) pair. These pin the fan-out invariants — walk files in order, complete only when
 * none remain, a failed file is resumable with prior files intact, additive mid-run growth, and a
 * total/terminal reducer. The inner FSM is exercised in machine.test.ts; here it is driven only
 * through `inner_event` to confirm forwarding.
 */

/** Drive a fresh run over `fileIds` through a list of events, returning the final state. */
function run(fileIds: string[], events: ProjectRunEvent[]): ProjectRunState {
  return events.reduce(
    (s, e) => reduceProject(s, e),
    createProjectRun(fileIds)
  );
}

describe("createProjectRun", () => {
  it("starts running at the first file with every file pending", () => {
    const s = createProjectRun(["A", "B", "C"]);
    expect(s.status).toBe("running");
    expect(s.cursor).toBe("A");
    expect(s.files).toEqual(["A", "B", "C"]);
    expect(s.coverage).toEqual({ A: "pending", B: "pending", C: "pending" });
    expect(s.failureFile).toBeNull();
    expect(s.inner).toEqual(createRun());
  });

  it("is complete at once when the project has no files (none remain — AC1)", () => {
    const s = createProjectRun([]);
    expect(isProjectComplete(s)).toBe(true);
    expect(s.cursor).toBeNull();
    expect(s.files).toEqual([]);
    expect(s.coverage).toEqual({});
  });
});

describe("walking files in order (AC1)", () => {
  it("advances to the next pending file as each one finishes", () => {
    // Scenario: Walk files in order — A done then B done → cursor at C.
    const s = run(
      ["A", "B", "C"],
      [{ type: "file_done" }, { type: "file_done" }]
    );
    expect(s.status).toBe("running");
    expect(s.cursor).toBe("C");
    expect(s.coverage).toEqual({ A: "done", B: "done", C: "pending" });
    expect(s.inner).toEqual(createRun()); // a fresh inner run for the newly focused file
  });

  it("skips a file and moves on without marking it done", () => {
    const s = reduceProject(createProjectRun(["A", "B"]), {
      type: "file_skipped",
    });
    expect(s.coverage.A).toBe("skipped");
    expect(s.cursor).toBe("B");
    expect(s.status).toBe("running");
  });

  it("completes when every file is done or skipped (AC1)", () => {
    // Scenario: Complete when none remain.
    const s = run(
      ["A", "B", "C"],
      [{ type: "file_done" }, { type: "file_skipped" }, { type: "file_done" }]
    );
    expect(isProjectComplete(s)).toBe(true);
    expect(s.cursor).toBeNull();
    expect(s.failureFile).toBeNull();
    expect(s.coverage).toEqual({ A: "done", B: "skipped", C: "done" });
  });
});

describe("a file fails mid-project (AC2)", () => {
  it("keeps prior files done and marks the focused file failed", () => {
    // Scenario: A is done and B fails → A stays done, B failed, resumable from B.
    const failed = run(
      ["A", "B", "C"],
      [{ type: "file_done" }, { type: "file_failed" }]
    );
    expect(failed.status).toBe("failed");
    expect(failed.failureFile).toBe("B");
    expect(failed.cursor).toBe("B"); // focus stays on the failed file
    expect(failed.coverage).toEqual({ A: "done", B: "failed", C: "pending" });
  });

  it("resumes exactly the failed file with a fresh inner run, prior saves intact", () => {
    const failed = run(
      ["A", "B", "C"],
      [{ type: "file_done" }, { type: "file_failed" }]
    );
    const resumed = reduceProject(failed, { type: "resume" });
    expect(resumed.status).toBe("running");
    expect(resumed.cursor).toBe("B");
    expect(resumed.failureFile).toBeNull();
    expect(resumed.coverage.A).toBe("done"); // prior file untouched
    expect(resumed.coverage.B).toBe("pending"); // re-opened to retry
    expect(resumed.inner).toEqual(createRun());
  });

  it("continues the flow normally after the retried file finishes", () => {
    const failed = run(
      ["A", "B", "C"],
      [{ type: "file_done" }, { type: "file_failed" }]
    );
    const after = reduceProject(reduceProject(failed, { type: "resume" }), {
      type: "file_done",
    });
    expect(after.coverage.B).toBe("done");
    expect(after.cursor).toBe("C");
    expect(after.status).toBe("running");
  });
});

describe("a file added during the run (AC3)", () => {
  it("inserts one pending entry and touches nothing else", () => {
    // Scenario: A is done and B is in focus; add D → D pending, A/B untouched.
    const base = reduceProject(createProjectRun(["A", "B"]), {
      type: "file_done",
    });
    const grown = reduceProject(base, { type: "file_added", fileId: "D" });
    expect(grown.files).toEqual(["A", "B", "D"]);
    expect(grown.coverage).toEqual({ A: "done", B: "pending", D: "pending" });
    expect(grown.cursor).toBe("B"); // focus unchanged
    expect(grown.status).toBe("running");
    expect(grown.inner).toBe(base.inner); // inner untouched (same reference)
  });

  it("walks into the added file once the earlier ones settle", () => {
    const s = run(
      ["A"],
      [
        { type: "file_added", fileId: "D" },
        { type: "file_done" }, // A done → advance to D
      ]
    );
    expect(s.cursor).toBe("D");
    expect(s.coverage).toEqual({ A: "done", D: "pending" });
  });

  it("ignores a file already in the run (idempotent)", () => {
    const s = createProjectRun(["A", "B"]);
    expect(reduceProject(s, { type: "file_added", fileId: "A" })).toEqual(s);
  });

  it("can add a file while the run is failed, leaving the failure intact", () => {
    const failed = reduceProject(createProjectRun(["A"]), {
      type: "file_failed",
    });
    const grown = reduceProject(failed, { type: "file_added", fileId: "D" });
    expect(grown.status).toBe("failed");
    expect(grown.failureFile).toBe("A");
    expect(grown.coverage).toEqual({ A: "failed", D: "pending" });
  });
});

describe("inner_event forwards to the focused file's inner FSM", () => {
  it("mirrors the inner HITL pause up as awaiting_review", () => {
    const s = reduceProject(createProjectRun(["A", "B"]), {
      type: "inner_event",
      event: { type: "step_proposed" },
    });
    expect(s.status).toBe("awaiting_review");
    expect(s.inner.status).toBe("awaiting_review");
    expect(s.inner.steps[STEP_ORDER[0]]).toBe("awaiting_review");
    expect(s.cursor).toBe("A"); // outer position unchanged
  });

  it("stays running (outer) when the inner step is accepted — the file's fate is an explicit file_done", () => {
    let s = reduceProject(createProjectRun(["A"]), {
      type: "inner_event",
      event: { type: "step_proposed" },
    });
    s = reduceProject(s, {
      type: "inner_event",
      event: { type: "step_accepted" },
    });
    expect(s.status).toBe("running");
    expect(s.inner.steps[STEP_ORDER[0]]).toBe("done");
    expect(s.coverage.A).toBe("pending"); // outer file not settled by inner progress
  });
});

describe("the reducer is total and terminal (AC4)", () => {
  it("ignores resume unless the run is failed", () => {
    const s = createProjectRun(["A", "B"]);
    expect(reduceProject(s, { type: "resume" })).toEqual(s);
  });

  it("ignores file_done / file_failed while failed (must resume first)", () => {
    const failed = reduceProject(createProjectRun(["A"]), {
      type: "file_failed",
    });
    expect(reduceProject(failed, { type: "file_done" })).toEqual(failed);
    expect(reduceProject(failed, { type: "file_failed" })).toEqual(failed);
  });

  it("ignores every event once complete, including file_added", () => {
    // Scenario: Invalid event ignored — run complete, any event → unchanged.
    const complete = run(["A"], [{ type: "file_done" }]);
    expect(isProjectComplete(complete)).toBe(true);
    for (const e of [
      { type: "file_done" } as const,
      { type: "file_skipped" } as const,
      { type: "file_failed" } as const,
      { type: "resume" } as const,
      { type: "file_added", fileId: "Z" } as const,
      { type: "inner_event", event: { type: "step_proposed" } } as const,
    ]) {
      expect(reduceProject(complete, e)).toEqual(complete);
    }
  });
});
