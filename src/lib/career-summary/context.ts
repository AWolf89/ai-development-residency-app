/**
 * Pure helpers that turn a user's claims into the grounded context a summary is written from
 * (Humble Object, CLAUDE.md §3). No IO, no React, no `server-only` — unit-tested with plain
 * inputs. The server (`generate.ts`) reads the claims; this shapes them; the prompt wraps the
 * result as untrusted before it reaches the model.
 */
import type { Claim } from "@/lib/claims/types";
import type { SummaryEvidenceItem } from "./types";

/** True when there is any evidence to ground a summary. With none, the UI shows a placeholder (AC3). */
export function hasEvidence(claims: Claim[]): boolean {
  return claims.length > 0;
}

/** Project a claim down to the fields that ground a summary sentence. */
export function toEvidenceItem(claim: Claim): SummaryEvidenceItem {
  return {
    title: claim.title,
    decision: claim.decision,
    category: claim.category,
    evidenceLinked: claim.status === "evidence_linked",
  };
}

/**
 * Render the evidence items as a compact, numbered block for the prompt. Deterministic and
 * side-effect-free so it is unit-tested directly. Each line carries only the user's own words
 * (title / decision) plus the facet and whether a file backs it — enough to ground the summary
 * without inviting the model to invent. Returns "" for no evidence (the caller never generates
 * in that case).
 */
export function buildSummaryContext(items: SummaryEvidenceItem[]): string {
  return items
    .map((item, i) => {
      const parts = [`${i + 1}. ${item.title}`];
      if (item.decision) {
        parts.push(`decision: ${item.decision}`);
      }
      if (item.category) {
        parts.push(`area: ${item.category}`);
      }
      parts.push(
        item.evidenceLinked ? "backed by a file" : "from recollection"
      );
      return parts.join(" — ");
    })
    .join("\n");
}
