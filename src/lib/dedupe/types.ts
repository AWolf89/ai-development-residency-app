/**
 * Shared types for near-duplicate claim detection (GF5, ADR-0029). Pure data shapes, with Zod as
 * the single source of truth for the candidate (it rides on the FSM states and is rehydrated), so
 * the matcher is unit-tested with plain inputs (Humble Object / Dependency Inversion, CLAUDE.md
 * §3). See docs/design/claim-dedupe-on-save.md.
 */
import { z } from "zod";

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
 * A near-duplicate match at the *chunk* level — the pure matcher's output. `chunkId` is the
 * `evidence_chunks` row id (the search RPC returns source_kind + title, not the record id); the
 * orchestrator resolves it to the backing `decision_record_id`. `title` is the existing claim's
 * title; `score` ranks. Not persisted — it is resolved into a `DuplicateCandidate` immediately.
 */
export type CandidateChunk = {
  chunkId: string;
  title: string;
  similarity: number;
  score: number;
};

/**
 * A resolved near-duplicate the user chooses between in the dedupe gate: the existing claim's
 * backing `recordId` (what "link to existing" attaches to) plus its `title`. Zod is the source of
 * truth because this rides on the FSM state. The orchestrator produces it from a `CandidateChunk`
 * by resolving the chunk to its record and dropping the draft's own record on a resave.
 */
export const duplicateCandidateSchema = z.object({
  recordId: z.string().min(1),
  title: z.string(),
  similarity: z.number(),
  score: z.number(),
});
export type DuplicateCandidate = z.infer<typeof duplicateCandidateSchema>;

/**
 * Cosine-similarity bar for treating a retrieved evidence hit as a near-duplicate of a draft.
 * Deliberately well above the 0.41 relevance floor (rag/config.ts): a duplicate is "basically
 * the same claim", not merely "related". Conservative on purpose — a false positive only costs
 * the user one extra click ("Save as new"). Tune against the eval set; never guess.
 */
export const NEAR_DUPLICATE_SIMILARITY = 0.6;

/** Never surface more than this many near-duplicate candidates in the dedupe gate. */
export const MAX_DUPLICATE_CANDIDATES = 3;
