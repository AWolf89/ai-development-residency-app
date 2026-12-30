/**
 * Pure progress state for an in-flight gap check (card F4).
 *
 * The gap check classifies one requirement per model call (ADR-0011), which takes
 * real time for a role with many requirements. The UI drives those calls one at a
 * time and feeds each completion in here as an event; this module turns the stream
 * of events into a small, display-ready `{ phase, done, total }` snapshot plus the
 * human-readable label the counter and the `role="status"` live region both show.
 *
 * No React, no IO — a `reduce(state, event)` router (CLAUDE.md §3, Humble Object):
 * the client component stays logic-free and this is unit-tested with canned events.
 */

/** Where the run is: before it starts, mid-run, or finished. */
export type GapProgressPhase = "idle" | "running" | "complete";

/** A display-ready snapshot of one gap-check run. */
export type GapProgressState = {
  phase: GapProgressPhase;
  /** Requirements classified so far (0…total). */
  done: number;
  /** Requirements this run will classify. */
  total: number;
};

/**
 * Events the client emits as it drives the run: one `start` with the requirement
 * count, one `requirement_done` per classified requirement (success or handled
 * failure — both advance the counter), and one `finish` when the loop ends.
 */
export type GapProgressEvent =
  | { type: "start"; total: number }
  | { type: "requirement_done" }
  | { type: "finish" };

export const initialGapProgress: GapProgressState = {
  phase: "idle",
  done: 0,
  total: 0,
};

/**
 * Advance the run by one event. Pure and total: unknown or out-of-phase events
 * return the state unchanged, and `done` never exceeds `total`.
 */
export function reduceGapProgress(
  state: GapProgressState,
  event: GapProgressEvent
): GapProgressState {
  switch (event.type) {
    case "start":
      return {
        phase: "running",
        done: 0,
        total: Math.max(0, event.total),
      };
    case "requirement_done":
      if (state.phase !== "running") {
        return state;
      }
      return { ...state, done: Math.min(state.done + 1, state.total) };
    case "finish":
      return { phase: "complete", total: state.total, done: state.total };
    default:
      return state;
  }
}

/** Progress as a 0–100 integer for a determinate bar (0 when nothing to do). */
export function gapProgressPercent(state: GapProgressState): number {
  if (state.total <= 0) {
    return 0;
  }
  return Math.round((state.done / state.total) * 100);
}

/**
 * The label shown beside the button and announced to screen readers. Carries the
 * N-of-M count so the wait reads as work getting done, not a frozen spinner (F4).
 * Idle has nothing to announce, so it is empty.
 */
export function gapProgressLabel(state: GapProgressState): string {
  const { phase, done, total } = state;
  if (phase === "idle" || total <= 0) {
    return "";
  }
  const requirementWord = total === 1 ? "requirement" : "requirements";
  if (phase === "complete") {
    return `Gap check complete. ${total} of ${total} ${requirementWord} checked.`;
  }
  return `Checking your evidence… ${done} of ${total} ${requirementWord} checked.`;
}
