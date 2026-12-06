/**
 * Types and the single source-of-truth schema for the Career Summary (Foundation, build order 46).
 *
 * The summary is generated from the user's own evidence, grounded so it can't claim what the
 * evidence doesn't support, and saved to `profiles.summary` only when the user accepts a draft.
 * Zod validates the model's structured output (R3 §2 — never "prompt begging"); the rest are plain
 * data shapes, free of Supabase and React, so the context builder and HITL reducer are unit-tested
 * with plain inputs (Humble Object, CLAUDE.md §3).
 */
import { z } from "zod";

/** Upper bound on a generated summary — a short paragraph, not an essay. Also caps output tokens. */
export const SUMMARY_MAX_CHARS = 1200;

/**
 * The model's structured output: a single grounded paragraph. `.max` keeps it a summary and
 * rejects a runaway reply; `.min(1)` rejects an empty string that would pass as "generated".
 */
export const careerSummarySchema = z.object({
  summary: z.string().trim().min(1).max(SUMMARY_MAX_CHARS),
});
export type CareerSummaryOutput = z.infer<typeof careerSummarySchema>;

/** One piece of the user's evidence, reduced to just what grounds a summary sentence. */
export type SummaryEvidenceItem = {
  title: string;
  decision: string | null;
  /** The facet it is filed under (leadership / delivery / …), or null. */
  category: string | null;
  /** True when the claim is backed by a linked file (vs. a recollection). */
  evidenceLinked: boolean;
};

/** What the server hands the context builder. */
export type SummaryContextInput = {
  displayName: string | null;
  evidence: SummaryEvidenceItem[];
};
