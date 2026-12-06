/**
 * The Career Summary HITL state machine (R1 §3.4, ADR-0013 pattern): a typed discriminated-union
 * state plus a pure `reduce(state, event)` router — not ad-hoc branching. No IO, no React, so it is
 * unit-tested with plain inputs (Humble Object, CLAUDE.md §3).
 *
 * The one load-bearing invariant: the saved summary changes ONLY on `saved`, which is valid ONLY in
 * `saving`, which is reachable ONLY from `draft` via `accept`. So a persist can never share a step
 * with generation — the model proposes, the user reviews, and nothing is written until an explicit
 * accept (AC2). Generation failures and regenerating-without-accepting leave `saved` untouched
 * (AC4/AC5).
 */

export type SummaryState =
  | { phase: "idle"; saved: string | null }
  | { phase: "generating"; saved: string | null }
  | {
      phase: "draft";
      saved: string | null;
      draft: string;
      error: string | null;
    }
  | { phase: "saving"; saved: string | null; draft: string }
  | { phase: "error"; saved: string | null; message: string };

export type SummaryEvent =
  | { type: "generate" }
  | { type: "generated"; draft: string }
  | { type: "generate_failed"; message: string }
  | { type: "edit_saved" }
  | { type: "edit"; draft: string }
  | { type: "accept" }
  | { type: "saved"; summary: string }
  | { type: "save_failed"; message: string }
  | { type: "cancel" };

/** The starting state: showing whatever is already saved (or null = nothing written yet). */
export function initSummaryState(saved: string | null): SummaryState {
  return { phase: "idle", saved };
}

/** Pure transition. Unknown (state, event) pairs are no-ops, so the UI can never wedge. */
export function reduce(state: SummaryState, event: SummaryEvent): SummaryState {
  switch (state.phase) {
    case "idle":
    case "error":
      // From a resting state: (re)generate, or hand-edit the existing saved summary. `saved` is
      // carried through unchanged — neither move touches the saved summary until an accept (AC5).
      if (event.type === "generate") {
        return { phase: "generating", saved: state.saved };
      }
      if (event.type === "edit_saved" && state.saved !== null) {
        return {
          phase: "draft",
          saved: state.saved,
          draft: state.saved,
          error: null,
        };
      }
      return state;

    case "generating":
      if (event.type === "generated") {
        return {
          phase: "draft",
          saved: state.saved,
          draft: event.draft,
          error: null,
        };
      }
      if (event.type === "generate_failed") {
        // Controlled failure: nothing partial is saved; the previously saved summary stands (AC4).
        return { phase: "error", saved: state.saved, message: event.message };
      }
      return state;

    case "draft":
      if (event.type === "edit") {
        return { ...state, draft: event.draft, error: null };
      }
      if (event.type === "generate") {
        return { phase: "generating", saved: state.saved };
      }
      if (event.type === "accept") {
        // The ONLY path into `saving` — the HITL gate. Nothing has been written yet.
        return { phase: "saving", saved: state.saved, draft: state.draft };
      }
      if (event.type === "cancel") {
        return { phase: "idle", saved: state.saved };
      }
      return state;

    case "saving":
      if (event.type === "saved") {
        // The one place `saved` changes.
        return { phase: "idle", saved: event.summary };
      }
      if (event.type === "save_failed") {
        // Keep the reviewed draft so the user can retry; the save did not go through.
        return {
          phase: "draft",
          saved: state.saved,
          draft: state.draft,
          error: event.message,
        };
      }
      return state;
  }
}
