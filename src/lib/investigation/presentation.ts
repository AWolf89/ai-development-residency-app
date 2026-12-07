/**
 * Pure presentation mapping for an Evidence Investigation Agent result shown in the
 * "Investigate" modal (EIA 6, ADR-0017). Turns one proposed `Finding` into the verdict
 * chip and the confidence line the modal renders, so the three labels tell ONE coherent
 * story (audit F6).
 *
 * The bug this fixes: when the search budget is exhausted with nothing citable, the
 * orchestrator proposes a `gap` finding with EMPTY citations but a `confidence` that can
 * still read "high" from an earlier step (orchestrator.ts — `lastConfidence`). The old
 * modal then showed "Development opportunity" + "No supporting evidence was found." +
 * "Confidence: High" together — contradictory.
 *
 * In an INVESTIGATION RESULT, a `gap` with no citations means "searched and found nothing
 * substantiating", which is honestly **Unverified**, not a Development opportunity — and
 * calling a nothing-found outcome "high confidence" is wrong, so the confidence label is
 * dropped. This reframing is scoped to the modal only: the Gap Check's own `gap` keeps its
 * "Development opportunity" meaning via `verdictToCategory` (presentation.ts), which is left
 * untouched. A genuinely cited met/partial/gap finding is displayed exactly as before.
 *
 * No React, no Supabase — so the mapping is unit-tested to the 80% floor behind the modal
 * boundary (Humble Object / Dependency Inversion, CLAUDE.md §3).
 */
import {
  verdictToCategory,
  type CategoryDisplay,
} from "@/lib/gap/presentation";
import type { Finding } from "./types";

const CONFIDENCE_LABEL: Record<Finding["confidence"], string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

export type FindingDisplay = {
  /** The verdict chip to render (Unverified for a null-evidence result). */
  category: CategoryDisplay;
  /**
   * The "Confidence: X" phrase, or null to suppress it. Suppressed for a null-evidence
   * result, where a confidence label would contradict the nothing-found verdict.
   */
  confidenceText: string | null;
};

/**
 * A null-evidence (nothing-substantiating) investigation result: the agent spent its budget
 * and produced a `gap` verdict with no citations. Decided from the finding alone — a `gap`
 * verdict AND empty citations — so a cited `gap` (if one ever occurs) is still shown as-is.
 */
export function isNullEvidence(finding: Finding): boolean {
  return finding.verdict === "gap" && finding.citations.length === 0;
}

/**
 * Map a proposed finding to what the modal renders. Null-evidence results read as
 * **Unverified** with the confidence label suppressed; every other finding keeps its own
 * verdict category and its "Confidence: X" phrase.
 */
export function findingDisplay(finding: Finding): FindingDisplay {
  if (isNullEvidence(finding)) {
    return {
      // `unknown` is the Gap Check's existing "Unverified" (orange) display — reuse it so
      // the two screens stay consistent without touching the global verdict mapping.
      category: verdictToCategory("unknown"),
      confidenceText: null,
    };
  }
  return {
    category: verdictToCategory(finding.verdict),
    confidenceText: `Confidence: ${CONFIDENCE_LABEL[finding.confidence]}`,
  };
}
