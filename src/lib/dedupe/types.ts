/**
 * Shared types for near-duplicate claim detection (GF5, ADR-0029). Pure data shapes, free of
 * Supabase and React, so the matcher is unit-tested with plain inputs (Humble Object /
 * Dependency Inversion, CLAUDE.md §3). See docs/design/claim-dedupe-on-save.md.
 */

/**
 * The minimal draft shape the matcher reads, mapped from a `CdmDraft` (interview) or a
 * `ProposedRecord` (propose) at the call site. Only the fields that describe the capability.
 */
export type DedupeDraft = {
  title: string;
  decision?: string | null;
  outcome?: string | null;
  situation?: string | null;
};

/**
 * A near-duplicate of a draft: an existing evidence chunk backed by a saved decision record.
 * `chunkId` is the `evidence_chunks` row id — the orchestrator resolves it to the backing
 * `decision_record_id` (the search RPC returns source_kind + title, not the record id) and
 * drops the draft's own record on a resave. `title` is shown in the gate; `score` ranks.
 */
export type DuplicateCandidate = {
  chunkId: string;
  title: string;
  similarity: number;
  score: number;
};

/**
 * Cosine-similarity bar for treating a retrieved evidence hit as a near-duplicate of a draft.
 * Deliberately well above the 0.41 relevance floor (rag/config.ts): a duplicate is "basically
 * the same claim", not merely "related". Conservative on purpose — a false positive only costs
 * the user one extra click ("Save as new"). Tune against the eval set; never guess.
 */
export const NEAR_DUPLICATE_SIMILARITY = 0.6;

/** Never surface more than this many near-duplicate candidates in the dedupe gate. */
export const MAX_DUPLICATE_CANDIDATES = 3;
