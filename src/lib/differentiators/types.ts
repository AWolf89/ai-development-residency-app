/**
 * Types and source-of-truth schemas for Differentiators (Foundation, build order 48): a curated,
 * evidence-cited set of the user's distinctive strengths. Generated from the user's own evidence,
 * each one grounded in real claims, and persisted only when the user accepts a suggestion.
 *
 * Zod validates both the model's structured output (R3 §2 — never "prompt begging") and the stored
 * JSON read back from the profile (defensive parse — the column is not trusted blindly). The rest
 * are plain data shapes, free of Supabase and React, so the context builder and HITL reducer are
 * unit-tested with plain inputs (Humble Object, CLAUDE.md §3).
 */
import { z } from "zod";

/** A differentiator is a short phrase, not a paragraph. Caps the model output too. */
export const DIFFERENTIATOR_MAX_CHARS = 200;
/** The most differentiators we suggest or keep — a lead-with shortlist, not a dump. */
export const MAX_DIFFERENTIATORS = 6;
/** Below this many claims the evidence is too thin to infer what sets someone apart (AC3). */
export const DIFFERENTIATORS_MIN_EVIDENCE = 3;

/**
 * The model's structured output: distinctive strengths, each citing the 1-based numbers of the
 * evidence items that back it. Numbers (not free text) so the server resolves them to real claims
 * deterministically and can drop anything ungrounded (AC1/AC3).
 */
export const differentiatorGenerationSchema = z.object({
  differentiators: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(DIFFERENTIATOR_MAX_CHARS),
        evidence: z.array(z.number().int().positive()).min(1),
      })
    )
    .max(MAX_DIFFERENTIATORS),
});
export type DifferentiatorGeneration = z.infer<
  typeof differentiatorGenerationSchema
>;

/** A resolved evidence reference on a differentiator — a real claim (record id + title). */
export const evidenceRefSchema = z.object({
  claimId: z.string().min(1),
  title: z.string().min(1),
});
export type EvidenceRef = z.infer<typeof evidenceRefSchema>;

/** A persisted (accepted) differentiator: the user-confirmed text and the claims that back it. */
export const differentiatorSchema = z.object({
  text: z.string().trim().min(1).max(DIFFERENTIATOR_MAX_CHARS),
  evidence: z.array(evidenceRefSchema).min(1),
});
export type Differentiator = z.infer<typeof differentiatorSchema>;

/** A suggestion under review: like a differentiator, plus a stable local id for list/curation. */
export type DifferentiatorSuggestion = Differentiator & { id: string };

/** The persisted differentiators state read from the profile. */
export type SavedDifferentiators = {
  /** Accepted differentiators, shown as tags. */
  accepted: Differentiator[];
  /** Normalized text of rejected differentiators, excluded from future suggestions (AC4). */
  rejected: string[];
};

/** Defensive parse of the stored `profiles.differentiators` JSON (unknown ⇒ []). */
export const storedDifferentiatorsSchema = z
  .array(differentiatorSchema)
  .catch([]);
/** Defensive parse of the stored `profiles.rejected_differentiators` JSON (unknown ⇒ []). */
export const storedRejectedSchema = z.array(z.string()).catch([]);
