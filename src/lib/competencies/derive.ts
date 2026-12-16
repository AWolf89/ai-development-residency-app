/**
 * Pure derivation of a claim's demonstrated competencies (ADR-0037, Option A).
 *
 * A claim's competencies are the distinct competencies its grounded framework skill tags roll up
 * to (`SKILL_COMPETENCY_ROLLUP`), reusing the exact same `skillsForClaim` derivation that powers
 * Demonstrated Skills (ADR-0020) — so competency is attributed from evidence, not hand-filed. The
 * stored `decision_records.category` is demoted to an **optional user override** that is unioned
 * on top of the derived set (manual filing still wins when set, ADR-0037).
 *
 * Membership is multi-valued: a claim demonstrating several skills demonstrates several
 * competencies, so a claim appears under every competency it demonstrates. Counts therefore do
 * **not** partition the total (sum ≥ total) — which is the honest picture.
 *
 * No Supabase, no React — unit-tested with canned inputs (Humble Object, CLAUDE.md §3).
 */
import type { Claim } from "@/lib/claims/types";
import { CLAIM_CATEGORIES } from "@/lib/claims/types";
import { skillsForClaim } from "@/lib/demonstrated-skills/claim-skills";
import type { TagsByFile } from "@/lib/demonstrated-skills/types";
import { competencyForSkill, type Competency } from "./rollup";

/** A claim's competencies keyed by `claim.id`, as the pages derive and the presentation reads. */
export type CompetenciesByClaim = Record<string, Competency[]>;

/**
 * The distinct competencies a single claim demonstrates, in the fixed facet order
 * (`CLAIM_CATEGORIES`) for a stable UI. Sources, in union:
 *  - the competencies its grounded framework skill tags roll up to (the derived, evidence-backed
 *    set), and
 *  - its `category` user override, if set (manual filing still counts).
 * Empty when the claim has no skill-tagged source files and no override — i.e. "Unfiled".
 */
export function competenciesForClaim(
  claim: Claim,
  tagsByFile: TagsByFile
): Competency[] {
  const present = new Set<Competency>();
  for (const skill of skillsForClaim(claim, tagsByFile)) {
    const competency = competencyForSkill(skill);
    if (competency !== null) {
      present.add(competency);
    }
  }
  // The stored category is an optional user override, unioned on top of the derived set.
  if (claim.category !== null) {
    present.add(claim.category);
  }
  return CLAIM_CATEGORIES.filter((category) => present.has(category));
}

/**
 * The competencies for every claim in a list, keyed by `claim.id` — the shape the pages pass to
 * the presentation facet helpers so those stay pure (no tag lookup inside the client component).
 */
export function buildCompetenciesByClaim(
  claims: Claim[],
  tagsByFile: TagsByFile
): CompetenciesByClaim {
  return Object.fromEntries(
    claims.map((claim) => [claim.id, competenciesForClaim(claim, tagsByFile)])
  );
}
