import { describe, it, expect } from "vitest";
import {
  reduce,
  initDifferentiatorsState,
  type DifferentiatorsState,
} from "./machine";
import type { DifferentiatorSuggestion } from "./types";

function suggestion(
  id: string,
  text = id,
  claimId = "c1"
): DifferentiatorSuggestion {
  return { id, text, evidence: [{ claimId, title: "A claim" }] };
}

const SAVED = {
  accepted: [{ text: "Kept", evidence: [{ claimId: "c9", title: "x" }] }],
  rejected: ["old reject"],
};

describe("initDifferentiatorsState", () => {
  it("starts idle carrying the saved accepted and rejected lists", () => {
    expect(initDifferentiatorsState(SAVED)).toEqual({
      phase: "idle",
      accepted: SAVED.accepted,
      rejected: SAVED.rejected,
    });
  });
});

describe("reduce — generation", () => {
  it("idle → generating on generate, preserving the lists", () => {
    const next = reduce(initDifferentiatorsState(SAVED), { type: "generate" });
    expect(next.phase).toBe("generating");
    expect(next.accepted).toEqual(SAVED.accepted);
    expect(next.rejected).toEqual(SAVED.rejected);
  });

  it("error → generating on generate (retry)", () => {
    const err: DifferentiatorsState = {
      phase: "error",
      accepted: [],
      rejected: [],
      message: "boom",
    };
    expect(reduce(err, { type: "generate" }).phase).toBe("generating");
  });

  it("generating → reviewing on generated", () => {
    const gen: DifferentiatorsState = {
      phase: "generating",
      accepted: [],
      rejected: [],
    };
    const next = reduce(gen, {
      type: "generated",
      suggestions: [suggestion("a")],
    });
    expect(next.phase).toBe("reviewing");
    if (next.phase === "reviewing") {
      expect(next.suggestions).toHaveLength(1);
    }
  });

  it("generating → error on generate_failed, keeping the message", () => {
    const gen: DifferentiatorsState = {
      phase: "generating",
      accepted: [],
      rejected: [],
    };
    const next = reduce(gen, { type: "generate_failed", message: "nope" });
    expect(next).toMatchObject({ phase: "error", message: "nope" });
  });
});

describe("reduce — reviewing / curation", () => {
  const reviewing: DifferentiatorsState = {
    phase: "reviewing",
    accepted: [],
    rejected: [],
    suggestions: [suggestion("a", "Alpha"), suggestion("b", "Beta")],
  };

  it("edit updates only the matching suggestion's text", () => {
    const next = reduce(reviewing, { type: "edit", id: "a", text: "Edited" });
    if (next.phase !== "reviewing") throw new Error("expected reviewing");
    expect(next.suggestions.find((s) => s.id === "a")?.text).toBe("Edited");
    expect(next.suggestions.find((s) => s.id === "b")?.text).toBe("Beta");
  });

  it("accepted moves the suggestion into accepted and drops it from review", () => {
    const next = reduce(reviewing, { type: "accepted", id: "a" });
    if (next.phase !== "reviewing") throw new Error("expected reviewing");
    expect(next.accepted).toEqual([
      { text: "Alpha", evidence: [{ claimId: "c1", title: "A claim" }] },
    ]);
    expect(next.suggestions.map((s) => s.id)).toEqual(["b"]);
  });

  it("rejected records the normalized text and drops the suggestion", () => {
    const next = reduce(reviewing, { type: "rejected", id: "b" });
    if (next.phase !== "reviewing") throw new Error("expected reviewing");
    expect(next.rejected).toEqual(["beta"]);
    expect(next.suggestions.map((s) => s.id)).toEqual(["a"]);
  });

  it("falls back to idle when the last suggestion is curated", () => {
    const one: DifferentiatorsState = {
      phase: "reviewing",
      accepted: [],
      rejected: [],
      suggestions: [suggestion("a", "Alpha")],
    };
    const next = reduce(one, { type: "accepted", id: "a" });
    expect(next.phase).toBe("idle");
    expect(next.accepted).toHaveLength(1);
  });

  it("dismiss returns to idle without touching the lists", () => {
    const next = reduce(reviewing, { type: "dismiss" });
    expect(next).toEqual({ phase: "idle", accepted: [], rejected: [] });
  });

  it("ignores accepted/rejected for an unknown id (no-op)", () => {
    expect(reduce(reviewing, { type: "accepted", id: "zzz" })).toBe(reviewing);
    expect(reduce(reviewing, { type: "rejected", id: "zzz" })).toBe(reviewing);
  });
});

describe("reduce — HITL invariant", () => {
  it("never mutates accepted/rejected outside accepted/rejected events", () => {
    const start = initDifferentiatorsState(SAVED);
    // generation path touches neither list
    const generating = reduce(start, { type: "generate" });
    expect(generating.accepted).toEqual(SAVED.accepted);
    expect(generating.rejected).toEqual(SAVED.rejected);
    const reviewing = reduce(generating, {
      type: "generated",
      suggestions: [suggestion("a")],
    });
    expect(reviewing.accepted).toEqual(SAVED.accepted);
    expect(reviewing.rejected).toEqual(SAVED.rejected);
    // editing a suggestion touches neither list
    const edited = reduce(reviewing, { type: "edit", id: "a", text: "New" });
    expect(edited.accepted).toEqual(SAVED.accepted);
    expect(edited.rejected).toEqual(SAVED.rejected);
  });

  it("is a no-op for events that do not apply to the current phase", () => {
    const idle = initDifferentiatorsState({ accepted: [], rejected: [] });
    expect(reduce(idle, { type: "accepted", id: "a" })).toBe(idle);
    expect(reduce(idle, { type: "generated", suggestions: [] })).toBe(idle);
  });
});
