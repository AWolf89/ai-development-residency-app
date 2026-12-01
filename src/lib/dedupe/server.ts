import "server-only";
import { createClient } from "@/lib/supabase/server";
import { retriever } from "@/lib/rag/retrieve";
import { findDuplicateClaims, type FindDuplicatesDeps } from "./find";
import type { DedupeDraft, DuplicateCandidate } from "./types";

/**
 * Production binding for near-duplicate detection (GF5, ADR-0029). The thin server boundary that
 * gives `findDuplicateClaims` its real retrieval + a resolver over `evidence_chunks`. RLS scopes
 * both to the signed-in user, so a candidate can only ever be one of their own claims.
 */
export async function defaultFindDuplicatesDeps(): Promise<FindDuplicatesDeps> {
  const supabase = await createClient();
  return {
    retrieveEvidence: (query) => retriever.retrieveEvidence(query),
    resolveChunkRecords: async (chunkIds) => {
      if (chunkIds.length === 0) return new Map();
      const { data } = await supabase
        .from("evidence_chunks")
        .select("id, decision_record_id")
        .in("id", chunkIds)
        .eq("source_kind", "decision_record");
      const map = new Map<string, string>();
      for (const row of data ?? []) {
        if (row.decision_record_id) {
          map.set(row.id as string, row.decision_record_id as string);
        }
      }
      return map;
    },
  };
}

/**
 * Detect existing claims that look like `draft` for the signed-in user. Best-effort: any failure
 * (retrieval, embedding, DB) yields no candidates, so the dedupe gate never blocks a save — it
 * only ever *adds* an option. `excludeRecordId` drops the draft's own record on a resave.
 */
export async function findDuplicatesForDraft(
  draft: DedupeDraft,
  opts?: { excludeRecordId?: string | null }
): Promise<DuplicateCandidate[]> {
  try {
    const deps = await defaultFindDuplicatesDeps();
    return await findDuplicateClaims(deps, {
      draft,
      excludeRecordId: opts?.excludeRecordId ?? null,
    });
  } catch (err) {
    console.error("duplicate detection failed", err);
    return [];
  }
}
