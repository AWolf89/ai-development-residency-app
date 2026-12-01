/**
 * The detection boundary for near-duplicate claims (GF5, ADR-0029). It wires the pure matcher to
 * real retrieval and resolves each matched chunk to its backing decision record, so both save
 * paths (interview + propose) share one honest detector. Dependencies are injected (Dependency
 * Inversion) — a fake retriever and a fake resolver in tests, no network — keeping this logic
 * unit-tested (Humble Object, CLAUDE.md §3).
 *
 * It is a READ: the server-rendered gate calls it while rendering the confirmation step. It never
 * writes, so it can never, on its own, create or merge a claim.
 */
import type { Retrieval } from "@/lib/rag/types";
import { candidateQuery, pickNearDuplicates } from "./matcher";
import {
  MAX_DUPLICATE_CANDIDATES,
  type DedupeDraft,
  type DuplicateCandidate,
} from "./types";

export type FindDuplicatesDeps = {
  /** Retrieve the user's own evidence for a query (RLS-scoped under the caller). */
  retrieveEvidence: (query: string) => Promise<Retrieval>;
  /**
   * Map evidence-chunk ids to their backing `decision_record_id`. Chunks not backed by a decision
   * record (or missing) are simply absent from the map. The search RPC does not return the record
   * id, so this resolves it from `evidence_chunks`.
   */
  resolveChunkRecords: (chunkIds: string[]) => Promise<Map<string, string>>;
};

/**
 * Find existing claims that look like `draft`: retrieve the user's evidence, keep the near
 * duplicates, resolve each to its backing record, drop the draft's own record (on a resave) and
 * any unresolved chunk, collapse to one entry per record (best score), rank and cap. Returns [] on
 * an empty draft or when nothing clears the bar.
 */
export async function findDuplicateClaims(
  deps: FindDuplicatesDeps,
  params: { draft: DedupeDraft; excludeRecordId: string | null }
): Promise<DuplicateCandidate[]> {
  const query = candidateQuery(params.draft);
  if (!query) return [];

  const { hits }: Retrieval = await deps.retrieveEvidence(query);
  const matches = pickNearDuplicates(hits);
  if (matches.length === 0) return [];

  const recordByChunk = await deps.resolveChunkRecords(
    matches.map((m) => m.chunkId)
  );

  // Collapse to one candidate per backing record, keeping the best-scoring chunk for each.
  const byRecord = new Map<string, DuplicateCandidate>();
  for (const match of matches) {
    const recordId = recordByChunk.get(match.chunkId);
    if (!recordId || recordId === params.excludeRecordId) continue;
    const prev = byRecord.get(recordId);
    if (!prev || match.score > prev.score) {
      byRecord.set(recordId, {
        recordId,
        title: match.title,
        similarity: match.similarity,
        score: match.score,
      });
    }
  }

  return [...byRecord.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_DUPLICATE_CANDIDATES);
}
