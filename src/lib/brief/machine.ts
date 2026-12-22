/**
 * The Brief Builder finite-state machine (card 37.2, ADR-0039; R1 — an explicit state machine, not
 * ad-hoc branching). A pure `reduce(state, event)` router with no side effects: the orchestrator
 * (builder.ts) does the model call, the idempotent append, and the summary regeneration, then feeds
 * each result back here as the next event. Unit-tested to 100% so the no-detail-loss guarantees are
 * auditable in one small module.
 *
 * The sequence is linear — `extracting_entry` → `appending` → `refreshing_summary` → `complete` —
 * with a `failed` terminal reachable from any step. A failure never touches the ledger's prior
 * entries; it only leaves the summary stale, which the next analyse/read regenerates.
 */
import type { BriefBuilderEvent, BriefBuilderState } from "./types";

/** Start a fresh build in `extracting_entry`. */
export function createBriefBuilder(): BriefBuilderState {
  return { status: "extracting_entry" };
}

/** True once the build has reached a terminal state. */
export function isTerminal(state: BriefBuilderState): boolean {
  return state.status === "complete" || state.status === "failed";
}

/**
 * The pure transition function. Any (state, event) pair that is not an allowed transition returns
 * the same state unchanged — invalid events are ignored, never thrown (mirrors the interview FSM).
 */
export function reduce(
  state: BriefBuilderState,
  event: BriefBuilderEvent
): BriefBuilderState {
  switch (state.status) {
    case "extracting_entry":
      if (event.type === "entry_extracted") {
        return {
          status: "appending",
          entry: event.entry,
          contentHash: event.contentHash,
        };
      }
      // No citable notes in this file → skip the append, still refresh the summary (no-op refresh).
      if (event.type === "entry_empty") {
        return { status: "refreshing_summary", appended: false };
      }
      if (event.type === "extract_failed") {
        return { status: "failed", step: "extract", reason: event.reason };
      }
      return state;

    case "appending":
      // The idempotent append ran: `inserted` is false when the same file+content was already in the
      // ledger (a retried analyse), true when a new row was added. Either way, refresh the summary.
      if (event.type === "appended") {
        return { status: "refreshing_summary", appended: event.inserted };
      }
      if (event.type === "append_failed") {
        return { status: "failed", step: "append", reason: event.reason };
      }
      return state;

    case "refreshing_summary":
      if (event.type === "summary_refreshed") {
        return { status: "complete", appended: state.appended };
      }
      if (event.type === "summary_failed") {
        return { status: "failed", step: "summary", reason: event.reason };
      }
      return state;

    case "complete":
    case "failed":
      return state; // terminal
  }
}
