/**
 * Pure near-duplicate matcher (GF5, ADR-0029). No IO and no `server-only` import: the
 * orchestrator runs the retrieval, feeds the hits here, and later resolves each candidate's
 * chunk id to its backing decision record. This module decides only "which retrieved hits look
 * like the same claim" — a deterministic predicate over hybrid-search hits, unit-tested with
 * canned inputs (Humble Object, CLAUDE.md §3).
 */
import type { Hit } from "@/lib/rag/types";
import {
  MAX_DUPLICATE_CANDIDATES,
  NEAR_DUPLICATE_SIMILARITY,
  type DedupeDraft,
  type DuplicateCandidate,
} from "./types";

/**
 * The text a draft is matched on: its capability in brief — title, then decision and outcome.
 * Blank/absent fields are dropped so the query is never padded with empty lines.
 */
export function candidateQuery(draft: DedupeDraft): string {
  return [draft.title, draft.decision, draft.outcome]
    .map((part) => (part ?? "").trim())
    .filter((part) => part.length > 0)
    .join("\n");
}

/**
 * From one evidence retrieval, pick the near-duplicates: hits backed by a saved decision record
 * (`source === "decision_record"`) whose cosine `similarity` clears the threshold. Ranked by
 * fused `score` (desc) and capped. A keyword-only hit (null similarity) is never enough on its
 * own — too loose for a "same claim" call. Pure: the orchestrator excludes the draft's own
 * record (by resolving `chunkId` → record id) after this.
 */
export function pickNearDuplicates(
  hits: Hit[],
  opts?: { threshold?: number; max?: number }
): DuplicateCandidate[] {
  const threshold = opts?.threshold ?? NEAR_DUPLICATE_SIMILARITY;
  const max = opts?.max ?? MAX_DUPLICATE_CANDIDATES;
  return hits
    .filter(
      (hit) =>
        hit.source === "decision_record" &&
        hit.similarity !== null &&
        hit.similarity >= threshold
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((hit) => ({
      chunkId: hit.id,
      title: hit.title,
      similarity: hit.similarity as number,
      score: hit.score,
    }));
}
