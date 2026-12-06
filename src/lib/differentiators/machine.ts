/**
 * The Differentiators HITL state machine (R1 §3.4, ADR-0013 pattern): a typed discriminated-union
 * state plus a pure `reduce(state, event)` router — not ad-hoc branching. No IO, no React, so it is
 * unit-tested with plain inputs (Humble Object, CLAUDE.md §3).
 *
 * The load-bearing invariant: `accepted` and `rejected` — the persisted lists — change ONLY on the
 * `accepted` / `rejected` events, which are valid ONLY in `reviewing` and are dispatched ONLY after
 * the server confirms the write. So a persist can never share a step with generation: the model
 * proposes, the user curates each suggestion, and nothing changes until an explicit accept or
 * reject. A rejection moves the text into `rejected`, which seeds the next generation's exclusions
 * (AC4). Generation and dismissal never touch either list.
 */
import type { Differentiator, DifferentiatorSuggestion } from "./types";
import { normalizeText } from "./context";

export type DifferentiatorsState =
  | { phase: "idle"; accepted: Differentiator[]; rejected: string[] }
  | { phase: "generating"; accepted: Differentiator[]; rejected: string[] }
  | {
      phase: "reviewing";
      accepted: Differentiator[];
      rejected: string[];
      suggestions: DifferentiatorSuggestion[];
    }
  | {
      phase: "error";
      accepted: Differentiator[];
      rejected: string[];
      message: string;
    };

export type DifferentiatorsEvent =
  | { type: "generate" }
  | { type: "generated"; suggestions: DifferentiatorSuggestion[] }
  | { type: "generate_failed"; message: string }
  | { type: "edit"; id: string; text: string }
  | { type: "accepted"; id: string }
  | { type: "rejected"; id: string }
  | { type: "dismiss" };

/** The starting state: showing whatever is already accepted, with the standing rejection list. */
export function initDifferentiatorsState(saved: {
  accepted: Differentiator[];
  rejected: string[];
}): DifferentiatorsState {
  return { phase: "idle", accepted: saved.accepted, rejected: saved.rejected };
}

/** Pure transition. Unknown (state, event) pairs are no-ops, so the UI can never wedge. */
export function reduce(
  state: DifferentiatorsState,
  event: DifferentiatorsEvent
): DifferentiatorsState {
  switch (state.phase) {
    case "idle":
    case "error":
      if (event.type === "generate") {
        return {
          phase: "generating",
          accepted: state.accepted,
          rejected: state.rejected,
        };
      }
      return state;

    case "generating":
      if (event.type === "generated") {
        return {
          phase: "reviewing",
          accepted: state.accepted,
          rejected: state.rejected,
          suggestions: event.suggestions,
        };
      }
      if (event.type === "generate_failed") {
        return {
          phase: "error",
          accepted: state.accepted,
          rejected: state.rejected,
          message: event.message,
        };
      }
      return state;

    case "reviewing": {
      if (event.type === "generate") {
        return {
          phase: "generating",
          accepted: state.accepted,
          rejected: state.rejected,
        };
      }
      if (event.type === "dismiss") {
        return {
          phase: "idle",
          accepted: state.accepted,
          rejected: state.rejected,
        };
      }
      if (event.type === "edit") {
        return {
          ...state,
          suggestions: state.suggestions.map((s) =>
            s.id === event.id ? { ...s, text: event.text } : s
          ),
        };
      }
      if (event.type === "accepted") {
        const chosen = state.suggestions.find((s) => s.id === event.id);
        if (!chosen) {
          return state;
        }
        const accepted = [
          ...state.accepted,
          { text: chosen.text, evidence: chosen.evidence },
        ];
        return settle(accepted, state.rejected, state.suggestions, event.id);
      }
      if (event.type === "rejected") {
        const chosen = state.suggestions.find((s) => s.id === event.id);
        if (!chosen) {
          return state;
        }
        const rejected = [...state.rejected, normalizeText(chosen.text)];
        return settle(state.accepted, rejected, state.suggestions, event.id);
      }
      return state;
    }
  }
}

/**
 * After a curated suggestion is persisted, drop it from the review list. When the list empties,
 * fall back to the resting view (the curation pass is done).
 */
function settle(
  accepted: Differentiator[],
  rejected: string[],
  suggestions: DifferentiatorSuggestion[],
  removedId: string
): DifferentiatorsState {
  const remaining = suggestions.filter((s) => s.id !== removedId);
  if (remaining.length === 0) {
    return { phase: "idle", accepted, rejected };
  }
  return { phase: "reviewing", accepted, rejected, suggestions: remaining };
}
