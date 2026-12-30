import { describe, it, expect } from "vitest";
import {
  initialGapProgress,
  reduceGapProgress,
  gapProgressPercent,
  gapProgressLabel,
  type GapProgressState,
} from "./progress";

describe("reduceGapProgress", () => {
  it("starts idle with nothing to do", () => {
    expect(initialGapProgress).toEqual({ phase: "idle", done: 0, total: 0 });
  });

  it("start moves to running and records the total", () => {
    const next = reduceGapProgress(initialGapProgress, {
      type: "start",
      total: 10,
    });
    expect(next).toEqual({ phase: "running", done: 0, total: 10 });
  });

  it("start resets a prior run's progress", () => {
    const stale: GapProgressState = { phase: "complete", done: 6, total: 6 };
    expect(reduceGapProgress(stale, { type: "start", total: 3 })).toEqual({
      phase: "running",
      done: 0,
      total: 3,
    });
  });

  it("clamps a negative start total to zero", () => {
    expect(
      reduceGapProgress(initialGapProgress, { type: "start", total: -4 })
    ).toEqual({ phase: "running", done: 0, total: 0 });
  });

  it("each requirement_done advances the counter while running", () => {
    let state = reduceGapProgress(initialGapProgress, {
      type: "start",
      total: 3,
    });
    state = reduceGapProgress(state, { type: "requirement_done" });
    expect(state.done).toBe(1);
    state = reduceGapProgress(state, { type: "requirement_done" });
    expect(state.done).toBe(2);
  });

  it("never lets done exceed total", () => {
    let state = reduceGapProgress(initialGapProgress, {
      type: "start",
      total: 2,
    });
    state = reduceGapProgress(state, { type: "requirement_done" });
    state = reduceGapProgress(state, { type: "requirement_done" });
    state = reduceGapProgress(state, { type: "requirement_done" });
    expect(state.done).toBe(2);
  });

  it("ignores requirement_done when not running", () => {
    expect(
      reduceGapProgress(initialGapProgress, { type: "requirement_done" })
    ).toBe(initialGapProgress);
    const complete: GapProgressState = { phase: "complete", done: 2, total: 2 };
    expect(reduceGapProgress(complete, { type: "requirement_done" })).toBe(
      complete
    );
  });

  it("finish marks the run complete and fills the counter", () => {
    const running: GapProgressState = { phase: "running", done: 4, total: 10 };
    expect(reduceGapProgress(running, { type: "finish" })).toEqual({
      phase: "complete",
      done: 10,
      total: 10,
    });
  });
});

describe("gapProgressPercent", () => {
  it("is 0 when there is nothing to do", () => {
    expect(gapProgressPercent(initialGapProgress)).toBe(0);
    expect(gapProgressPercent({ phase: "running", done: 0, total: 0 })).toBe(0);
  });

  it("reports rounded completion", () => {
    expect(gapProgressPercent({ phase: "running", done: 1, total: 3 })).toBe(
      33
    );
    expect(gapProgressPercent({ phase: "running", done: 5, total: 10 })).toBe(
      50
    );
    expect(gapProgressPercent({ phase: "complete", done: 6, total: 6 })).toBe(
      100
    );
  });
});

describe("gapProgressLabel", () => {
  it("is empty while idle", () => {
    expect(gapProgressLabel(initialGapProgress)).toBe("");
  });

  it("announces the N-of-M count while running", () => {
    expect(gapProgressLabel({ phase: "running", done: 3, total: 10 })).toBe(
      "Checking your evidence… 3 of 10 requirements checked."
    );
  });

  it("announces completion", () => {
    expect(gapProgressLabel({ phase: "complete", done: 10, total: 10 })).toBe(
      "Gap check complete. 10 of 10 requirements checked."
    );
  });

  it("uses the singular for a one-requirement role", () => {
    expect(gapProgressLabel({ phase: "running", done: 0, total: 1 })).toBe(
      "Checking your evidence… 0 of 1 requirement checked."
    );
  });
});
