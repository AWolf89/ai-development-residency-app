/**
 * Pure presentation mapping for the Evidence Profile (ADR-0015): status → chip, the summary
 * line, the facet tabs, and claim filtering. No React, no Supabase, so it is unit-tested to
 * the 80% floor behind the page boundary (Humble Object, CLAUDE.md §3).
 */
import { CLAIM_CATEGORIES } from "./types";
import type { Claim, ClaimCategory, ClaimStatus } from "./types";
import type { TagTone } from "@/theme-tokens";

/** The chip label + tone for each derived status (reuses the existing StatusChip tones). */
export type StatusDisplay = { label: string; tone: TagTone };

const STATUS_DISPLAY: Record<ClaimStatus, StatusDisplay> = {
  evidence_linked: { label: "Evidence-linked", tone: "green" },
  recollection: { label: "Your recollection", tone: "blue" },
  self_reported_metric: { label: "Self-reported metric", tone: "orange" },
};

export function statusDisplay(status: ClaimStatus): StatusDisplay {
  return STATUS_DISPLAY[status];
}

/** Human label for a facet (used on tabs and the record form). */
const CATEGORY_LABELS: Record<ClaimCategory, string> = {
  leadership: "Leadership",
  delivery: "Delivery",
  stakeholders: "Stakeholders",
  technical: "Technical",
};

export function categoryLabel(category: ClaimCategory): string {
  return CATEGORY_LABELS[category];
}

/** The summary line: claim count, distinct supporting files, and the last-updated date. */
export type ClaimSummary = {
  claimCount: number;
  sourceCount: number;
  /** ISO string of the most recently updated claim, or null when there are none. */
  lastUpdated: string | null;
};

export function summarize(claims: Claim[]): ClaimSummary {
  const files = new Set<string>();
  let lastUpdated: string | null = null;
  for (const claim of claims) {
    for (const id of claim.sourceFileIds) {
      files.add(id);
    }
    if (lastUpdated === null || claim.updatedAt > lastUpdated) {
      lastUpdated = claim.updatedAt;
    }
  }
  return { claimCount: claims.length, sourceCount: files.size, lastUpdated };
}

/** Render the summary line as text, e.g. "24 claims · 9 sources · last updated 11/17/2026". */
export function summaryLine(summary: ClaimSummary): string {
  const parts = [
    `${summary.claimCount} claim${summary.claimCount === 1 ? "" : "s"}`,
    `${summary.sourceCount} source${summary.sourceCount === 1 ? "" : "s"}`,
  ];
  if (summary.lastUpdated !== null) {
    parts.push(
      `last updated ${new Date(summary.lastUpdated).toLocaleDateString()}`
    );
  }
  return parts.join(" · ");
}

/**
 * A filter facet is a competency, the catch-all "all", or "unfiled". A claim's competencies are
 * **derived on read** from its grounded framework skill tags (ADR-0037): `competenciesByClaim`
 * maps `claim.id` → the competencies its evidence rolls up to (with the stored
 * `decision_records.category` demoted to an optional user override, unioned in). So the facet
 * populates itself from evidence rather than the hand-set `category` that agents left null (QA F3).
 *
 * Membership is **multi-valued**: a claim can demonstrate several competencies, so the competency
 * counts do not partition the total (sum ≥ total) — a claim appears under every competency it
 * demonstrates. "Unfiled" now means a claim whose evidence rolls up to no competency (no framework
 * skill tags yet, and no override) — a genuine "needs investigating" signal, not "the user didn't
 * pick."
 */
export type Facet = ClaimCategory | "all" | "unfiled";

/** The key + label for the "no competency derived" bucket (not a `ClaimCategory`). */
const UNFILED_FACET = "unfiled" as const;
const UNFILED_LABEL = "Unfiled";

export type FacetTab = { key: Facet; label: string; count: number };

/** A claim's derived competencies keyed by `claim.id` (from `buildCompetenciesByClaim`). */
export type CompetenciesByClaim = Record<string, ClaimCategory[]>;

/** The derived competencies for one claim, or `[]` when none were derived. */
function competenciesOf(
  claim: Claim,
  competenciesByClaim: CompetenciesByClaim
): ClaimCategory[] {
  return competenciesByClaim[claim.id] ?? [];
}

/**
 * Build the filter tabs: "All", the four fixed competency facets (always shown so the tabs are
 * stable), then "Unfiled" for claims whose evidence rolls up to no competency — shown only when at
 * least one such claim exists. Because membership is multi-valued (ADR-0037), a claim counts toward
 * every competency it demonstrates, so the four competency counts do **not** sum to "All"
 * (sum ≥ total); "Unfiled" is disjoint from the four. Every tab still filters to exactly its claims.
 */
export function buildFacetTabs(
  claims: Claim[],
  competenciesByClaim: CompetenciesByClaim
): FacetTab[] {
  const counts = new Map<ClaimCategory, number>();
  let unfiled = 0;
  for (const claim of claims) {
    const competencies = competenciesOf(claim, competenciesByClaim);
    if (competencies.length === 0) {
      unfiled += 1;
      continue;
    }
    for (const category of competencies) {
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
  }
  const tabs: FacetTab[] = [{ key: "all", label: "All", count: claims.length }];
  for (const category of CLAIM_CATEGORIES) {
    tabs.push({
      key: category,
      label: CATEGORY_LABELS[category],
      count: counts.get(category) ?? 0,
    });
  }
  // Only surface "Unfiled" when there are unfiled claims — a fully-covered profile shows no empty tab.
  if (unfiled > 0) {
    tabs.push({ key: UNFILED_FACET, label: UNFILED_LABEL, count: unfiled });
  }
  return tabs;
}

/** Validate a raw `?facet=` value into a Facet, defaulting to "all". */
export function parseFacet(value: string | undefined): Facet {
  if (value === "all" || value === UNFILED_FACET) {
    return value;
  }
  return (CLAIM_CATEGORIES as readonly string[]).includes(value ?? "")
    ? (value as ClaimCategory)
    : "all";
}

/**
 * Claims shown for a facet: "all" shows everything; "unfiled" shows claims with no derived
 * competency; a competency shows every claim that demonstrates it (multi-valued, so a claim can
 * show under more than one competency tab).
 */
export function filterClaims(
  claims: Claim[],
  facet: Facet,
  competenciesByClaim: CompetenciesByClaim
): Claim[] {
  if (facet === "all") {
    return claims;
  }
  if (facet === UNFILED_FACET) {
    return claims.filter(
      (claim) => competenciesOf(claim, competenciesByClaim).length === 0
    );
  }
  return claims.filter((claim) =>
    competenciesOf(claim, competenciesByClaim).includes(facet)
  );
}

/** The "used in" line for a claim's detail panel; null when it is not used anywhere yet. */
export function usageLine(claim: Claim): string | null {
  const parts: string[] = [];
  if (claim.usage.fromInterview) {
    parts.push("1 interview");
  }
  if (claim.usage.requirementMatches > 0) {
    const n = claim.usage.requirementMatches;
    parts.push(`${n} gap-check match${n === 1 ? "" : "es"}`);
  }
  return parts.length > 0 ? `Used in: ${parts.join(", ")}` : null;
}
