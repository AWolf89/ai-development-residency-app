/**
 * The Brief Builder orchestrator (card 37.2, ADR-0039) — the Humble Object that performs the IO
 * around the pure pieces and drives the FSM. Its dependencies (the model extraction call and the
 * store) are INJECTED, so the whole loop is unit-tested with fakes and no network/database (DI,
 * CLAUDE.md §3). The `server-only` wiring that binds `runStructured` + the Supabase store lives in
 * repository.ts.
 *
 * It holds no control-flow policy: the FSM (machine.ts) decides transitions, grounding (validate.ts)
 * decides what is citable, and the store logic (store.ts) decides append + supersede. This module
 * only sequences the side effects and feeds each result back as an event.
 */
import { createBriefBuilder, isTerminal, reduce } from "./machine";
import { groundEntry, isEntryEmpty } from "./validate";
import { assembleSummary, contentHash, fingerprintEntries } from "./assemble";
import { appendFileEntry, type BriefStore } from "./store";
import type { BriefBuilderState, BriefEntryContent } from "./types";

export type BriefBuilderDeps = {
  /** Extract this file's grounded entry in ONE bounded model call (wraps runStructured). */
  extractEntry: (fileText: string) => Promise<BriefEntryContent>;
  store: BriefStore;
};

export type BuildBriefInput = {
  userId: string;
  projectId: string;
  sourceFileId: string | null;
  fileText: string;
};

export type BuildBriefResult = {
  state: BriefBuilderState;
  /** Whether a new ledger row was inserted (false on a duplicate/empty entry). */
  appended: boolean;
};

function reason(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 300);
}

/**
 * Build (or refresh) the project brief as a consequence of analysing one file. Extract the entry →
 * ground it → idempotently append it → regenerate the summary from the project's live entries. A
 * failure at any step stops the build in `failed`, leaving the ledger's prior entries intact and
 * the summary merely stale (recovered on the next analyse/read).
 */
export async function buildBrief(
  deps: BriefBuilderDeps,
  input: BuildBriefInput
): Promise<BuildBriefResult> {
  let state = createBriefBuilder();

  while (!isTerminal(state)) {
    switch (state.status) {
      case "extracting_entry": {
        try {
          const raw = await deps.extractEntry(input.fileText);
          const grounded = groundEntry(raw);
          state = isEntryEmpty(grounded)
            ? reduce(state, { type: "entry_empty" })
            : reduce(state, {
                type: "entry_extracted",
                entry: grounded,
                contentHash: contentHash(grounded),
              });
        } catch (err) {
          state = reduce(state, {
            type: "extract_failed",
            reason: reason(err),
          });
        }
        break;
      }

      case "appending": {
        try {
          const { inserted } = await appendFileEntry(deps.store, {
            userId: input.userId,
            projectId: input.projectId,
            sourceFileId: input.sourceFileId,
            content: state.entry,
            contentHash: state.contentHash,
          });
          state = reduce(state, { type: "appended", inserted });
        } catch (err) {
          state = reduce(state, { type: "append_failed", reason: reason(err) });
        }
        break;
      }

      case "refreshing_summary": {
        try {
          const entries = await deps.store.listLiveEntries(input.projectId);
          await deps.store.upsertBrief({
            userId: input.userId,
            projectId: input.projectId,
            summary: assembleSummary(entries),
            fingerprint: fingerprintEntries(entries),
          });
          state = reduce(state, { type: "summary_refreshed" });
        } catch (err) {
          state = reduce(state, {
            type: "summary_failed",
            reason: reason(err),
          });
        }
        break;
      }
    }
  }

  const appended = state.status === "complete" ? state.appended : false;
  return { state, appended };
}
