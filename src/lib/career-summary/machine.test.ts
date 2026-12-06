import { describe, it, expect } from "vitest";
import {
  reduce,
  initSummaryState,
  type SummaryState,
  type SummaryEvent,
} from "./machine";

/** Apply a sequence of events from an initial state. */
function run(start: SummaryState, events: SummaryEvent[]): SummaryState {
  return events.reduce(reduce, start);
}

describe("career-summary HITL machine", () => {
  it("starts idle showing whatever is saved", () => {
    expect(initSummaryState(null)).toEqual({ phase: "idle", saved: null });
    expect(initSummaryState("hi")).toEqual({ phase: "idle", saved: "hi" });
  });

  it("generate → generated puts an editable draft under review, saving nothing", () => {
    const state = run(initSummaryState(null), [
      { type: "generate" },
      { type: "generated", draft: "A grounded paragraph." },
    ]);
    expect(state).toEqual({
      phase: "draft",
      saved: null,
      draft: "A grounded paragraph.",
      error: null,
    });
  });

  it("accept is the ONLY path to saving, and saved changes ONLY on `saved`", () => {
    const draft: SummaryState = {
      phase: "draft",
      saved: "old",
      draft: "new text",
      error: null,
    };
    const saving = reduce(draft, { type: "accept" });
    expect(saving).toEqual({
      phase: "saving",
      saved: "old",
      draft: "new text",
    });

    const done = reduce(saving, { type: "saved", summary: "new text" });
    expect(done).toEqual({ phase: "idle", saved: "new text" });

    // `saved` cannot change from any non-saving state: accept from idle is a no-op.
    expect(reduce(initSummaryState("old"), { type: "accept" })).toEqual({
      phase: "idle",
      saved: "old",
    });
    // And a `saved` event is ignored outside `saving`.
    expect(reduce(draft, { type: "saved", summary: "sneaky" })).toBe(draft);
  });

  it("editing a draft updates its text and clears any prior error", () => {
    const draft: SummaryState = {
      phase: "draft",
      saved: null,
      draft: "v1",
      error: "earlier save failed",
    };
    expect(reduce(draft, { type: "edit", draft: "v2" })).toEqual({
      phase: "draft",
      saved: null,
      draft: "v2",
      error: null,
    });
  });

  it("regenerating from a draft re-enters generating with the saved summary intact (AC5)", () => {
    const state = run(initSummaryState("kept"), [
      { type: "edit_saved" },
      { type: "generate" },
    ]);
    expect(state).toEqual({ phase: "generating", saved: "kept" });
  });

  it("a generation failure goes to a controlled error and preserves the saved summary (AC4/AC5)", () => {
    const state = run(initSummaryState("kept"), [
      { type: "generate" },
      { type: "generate_failed", message: "try again" },
    ]);
    expect(state).toEqual({
      phase: "error",
      saved: "kept",
      message: "try again",
    });
    // From error, regenerating still keeps the saved summary.
    expect(reduce(state, { type: "generate" })).toEqual({
      phase: "generating",
      saved: "kept",
    });
  });

  it("cancelling a draft returns to idle with the saved summary intact (AC5)", () => {
    const draft: SummaryState = {
      phase: "draft",
      saved: "kept",
      draft: "unaccepted edits",
      error: null,
    };
    expect(reduce(draft, { type: "cancel" })).toEqual({
      phase: "idle",
      saved: "kept",
    });
  });

  it("a failed save keeps the reviewed draft so it can be retried", () => {
    const saving: SummaryState = {
      phase: "saving",
      saved: "old",
      draft: "new",
    };
    expect(reduce(saving, { type: "save_failed", message: "db down" })).toEqual(
      {
        phase: "draft",
        saved: "old",
        draft: "new",
        error: "db down",
      }
    );
  });

  it("edit_saved only opens a draft when there is a saved summary to edit", () => {
    expect(reduce(initSummaryState(null), { type: "edit_saved" })).toEqual({
      phase: "idle",
      saved: null,
    });
    expect(reduce(initSummaryState("text"), { type: "edit_saved" })).toEqual({
      phase: "draft",
      saved: "text",
      draft: "text",
      error: null,
    });
  });

  it("ignores events that don't apply to the current phase", () => {
    const generating: SummaryState = { phase: "generating", saved: null };
    expect(reduce(generating, { type: "edit", draft: "x" })).toBe(generating);
    expect(reduce(generating, { type: "cancel" })).toBe(generating);
  });
});
