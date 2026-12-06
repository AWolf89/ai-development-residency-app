/**
 * Pure helpers that turn a user's claims into the grounded context differentiators are inferred
 * from, and that shape the model's reply back into grounded suggestions (Humble Object,
 * CLAUDE.md §3). No IO, no React, no `server-only` — unit-tested with plain inputs. The server
 * (`generate.ts`) reads the claims; this numbers them for the prompt and resolves the model's
 * citations back to real claims; the prompt wraps the text as untrusted before the model sees it.
 */
import type { Claim } from "@/lib/claims/types";
import type {
  Differentiator,
  DifferentiatorSuggestion,
  EvidenceRef,
} from "./types";
import { DIFFERENTIATORS_MIN_EVIDENCE } from "./types";

/** A claim reduced to what grounds a differentiator, keeping the id so citations resolve back. */
export type DiffEvidenceItem = {
  claimId: string;
  title: string;
  decision: string | null;
  category: string | null;
  evidenceLinked: boolean;
};

/** True when there is enough evidence to infer distinctive strengths (AC3 guards the thin case). */
export function hasEnoughEvidence(claims: Claim[]): boolean {
  return claims.length >= DIFFERENTIATORS_MIN_EVIDENCE;
}

/** Project a claim down to the fields that ground a differentiator (keeps its record id). */
export function toDiffEvidenceItem(claim: Claim): DiffEvidenceItem {
  return {
    claimId: claim.id,
    title: claim.title,
    decision: claim.decision,
    category: claim.category,
    evidenceLinked: claim.status === "evidence_linked",
  };
}

/**
 * Render the evidence items as a compact, numbered block for the prompt (1-based, matching the
 * citation numbers the model returns). Deterministic and side-effect-free. Each line carries only
 * the user's own words plus the facet and whether a file backs it — enough to ground without
 * inviting invention.
 */
export function buildDifferentiatorContext(items: DiffEvidenceItem[]): string {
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

/** Normalize differentiator text for de-dup / rejection matching (case & whitespace insensitive). */
export function normalizeText(text: string): string {
  return text.trim().toLowerCase();
}

/** Resolve the model's 1-based evidence numbers to real claims; drop out-of-range; dedupe by id. */
export function resolveEvidence(
  items: DiffEvidenceItem[],
  numbers: number[]
): EvidenceRef[] {
  const out: EvidenceRef[] = [];
  const seen = new Set<string>();
  for (const n of numbers) {
    const item = items[n - 1];
    if (!item || seen.has(item.claimId)) {
      continue;
    }
    seen.add(item.claimId);
    out.push({ claimId: item.claimId, title: item.title });
  }
  return out;
}

/**
 * Shape the model's output into review suggestions: resolve each citation to real claims, DROP any
 * with no valid evidence (never surface an invented/ungrounded differentiator — AC1/AC3), drop
 * ones the user already rejected (AC4) or accepted, de-dup, and cap. Pure, so grounding is
 * unit-tested without the model.
 */
export function buildSuggestions(
  items: DiffEvidenceItem[],
  generated: { text: string; evidence: number[] }[],
  rejected: string[],
  accepted: Differentiator[],
  max: number
): DifferentiatorSuggestion[] {
  const rejectedSet = new Set(rejected.map(normalizeText));
  const acceptedSet = new Set(accepted.map((a) => normalizeText(a.text)));
  const seen = new Set<string>();
  const out: DifferentiatorSuggestion[] = [];

  for (const g of generated) {
    const text = g.text.trim();
    const key = normalizeText(text);
    if (
      text.length === 0 ||
      seen.has(key) ||
      rejectedSet.has(key) ||
      acceptedSet.has(key)
    ) {
      continue;
    }
    const evidence = resolveEvidence(items, g.evidence);
    if (evidence.length === 0) {
      continue; // ungrounded ⇒ never surfaced
    }
    seen.add(key);
    out.push({ id: key, text, evidence });
    if (out.length >= max) {
      break;
    }
  }
  return out;
}
