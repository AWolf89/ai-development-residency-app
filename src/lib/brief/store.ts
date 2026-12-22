/**
 * The brief's persistence boundary (card 37.2/37.4, ADR-0039), as a typed interface so the Brief
 * Builder depends on an abstraction, not on Supabase (Dependency Inversion, CLAUDE.md §3). The real
 * Supabase implementation lives in repository.ts; tests inject an in-memory fake. The append and
 * freshness ORCHESTRATION lives here as pure functions over that interface, so the no-detail-loss
 * invariants (I1, I2) are proven against a fake store with no database.
 */
import { assembleSummary, fingerprintEntries } from "./assemble";
import type { BriefEntryContent, BriefEntryRecord, BriefRecord } from "./types";

export type AppendEntryInput = {
  userId: string;
  projectId: string;
  sourceFileId: string | null;
  content: BriefEntryContent;
  contentHash: string;
};

export type UpsertBriefInput = {
  userId: string;
  projectId: string;
  summary: string;
  fingerprint: string;
};

export interface BriefStore {
  /** The project's live (non-superseded) entries, oldest-first. */
  listLiveEntries(projectId: string): Promise<BriefEntryRecord[]>;
  /**
   * Insert one entry, idempotently (R2 §2): on a `(project_id, source_file_id, content_hash)`
   * conflict it inserts nothing and reports `inserted: false`, returning the existing row's id.
   */
  insertEntryIfNew(
    input: AppendEntryInput
  ): Promise<{ id: string; inserted: boolean }>;
  /**
   * Mark every OTHER live entry for the same file superseded, keeping `keepId`. Scoped to one file
   * (I1): it never touches another file's entries.
   */
  supersedeOtherFileEntries(
    projectId: string,
    sourceFileId: string,
    keepId: string
  ): Promise<number>;
  /** Tombstone (supersede) all live entries for a file — used when the file is deleted (I2/37.4). */
  tombstoneFileEntries(
    projectId: string,
    sourceFileId: string
  ): Promise<number>;
  getBrief(projectId: string): Promise<BriefRecord | null>;
  upsertBrief(input: UpsertBriefInput): Promise<void>;
}

/**
 * Append one file's entry to the ledger (I1 + I2). Insert first (idempotent); only when a NEW row
 * was actually inserted do we supersede that file's PRIOR entries — scoped to this file, so files
 * 1…N−1 are never touched. A duplicate (identical re-analyse) inserts nothing and supersedes
 * nothing, keeping the existing live row as-is.
 */
export async function appendFileEntry(
  store: BriefStore,
  input: AppendEntryInput
): Promise<{ id: string; inserted: boolean }> {
  const { id, inserted } = await store.insertEntryIfNew(input);
  if (inserted && input.sourceFileId !== null) {
    await store.supersedeOtherFileEntries(
      input.projectId,
      input.sourceFileId,
      id
    );
  }
  return { id, inserted };
}

/**
 * Regenerate the summary view from the project's current live entries and store it with a fresh
 * fingerprint + bumped version. Pure regeneration over the ledger (I3) — the ledger is untouched.
 * Returns the assembled summary (empty string when the project has no live entries).
 */
export async function regenerateBrief(
  store: BriefStore,
  args: { userId: string; projectId: string }
): Promise<string> {
  const entries = await store.listLiveEntries(args.projectId);
  const summary = assembleSummary(entries);
  const fingerprint = fingerprintEntries(entries);
  await store.upsertBrief({
    userId: args.userId,
    projectId: args.projectId,
    summary,
    fingerprint,
  });
  return summary;
}

/**
 * Tombstone a deleted/changed file's entries, then regenerate the summary (37.4). Keeps the ledger
 * append-only (the rows are superseded, not destroyed) while dropping the file's content from the
 * readable view.
 */
export async function tombstoneAndRefresh(
  store: BriefStore,
  args: { userId: string; projectId: string; sourceFileId: string }
): Promise<string> {
  await store.tombstoneFileEntries(args.projectId, args.sourceFileId);
  return regenerateBrief(store, args);
}

/**
 * Resolve a fresh summary for reading (37.4 freshness / 37.5 consumption). If the stored brief's
 * fingerprint no longer matches the live entry set (a file was deleted or re-analysed since), the
 * summary is regenerated before being returned. Returns null when the project has no live entries.
 */
export async function ensureFreshBrief(
  store: BriefStore,
  args: { userId: string; projectId: string }
): Promise<string | null> {
  const entries = await store.listLiveEntries(args.projectId);
  if (entries.length === 0) return null;

  const current = fingerprintEntries(entries);
  const brief = await store.getBrief(args.projectId);
  if (brief && brief.fingerprint === current) {
    return brief.summary;
  }
  // Stale or missing → regenerate from the live ledger before use.
  return regenerateBrief(store, args);
}
