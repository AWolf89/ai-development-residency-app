/**
 * Pure derivation of Top Demonstrated Skills from evidence (build order 47).
 *
 * A "demonstrated skill" is a framework **skills** reference tag (ADR-0020) that sits on a file
 * backing at least one of the user's claims. Skills are ranked by how many *distinct* claims
 * carry them, so the tags read as proof, not self-assertion. The same predicate drives the
 * claim filter (`claimsForSkill`), so the count shown on a tag always equals the number of
 * claims it filters to. No Supabase, no React — unit-tested with plain inputs (Humble Object,
 * CLAUDE.md §3).
 */
import type { Claim } from "@/lib/claims/types";
import type { DemonstratedSkill, TagsByFile } from "./types";
import { TOP_SKILLS_LIMIT } from "./types";

/**
 * Only framework "skills" tags count as demonstrated skills — not duties, activities,
 * deliverables, O*NET occupations, or the other taggable entity types (file-analysis
 * `TAGGABLE_FRAMEWORK_ENTITIES`). This keeps the band honest about what a "skill" is.
 */
export const SKILL_ENTITY_TYPE = "skills";

/** Case/whitespace-insensitive key so the same skill from different files is counted once. */
function normalize(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * The distinct skills a single claim demonstrates: the "skills" tags on its supporting sources,
 * as a `normalizedKey → displayName` map (first-seen display name wins). A claim's sources are its
 * supporting files AND its own backing record (`claim.id`) — an interview record has no file but
 * its text is tagged against the framework on accept (ADR-0037, AC6), keyed by the record id.
 */
function skillsForClaim(
  claim: Claim,
  tagsByFile: TagsByFile
): Map<string, string> {
  const out = new Map<string, string>();
  for (const sourceId of [...claim.sourceFileIds, claim.id]) {
    for (const tag of tagsByFile[sourceId] ?? []) {
      if (tag.entityType !== SKILL_ENTITY_TYPE) {
        continue;
      }
      const display = tag.name.trim();
      if (display.length === 0) {
        continue;
      }
      const key = normalize(display);
      if (!out.has(key)) {
        out.set(key, display);
      }
    }
  }
  return out;
}

/**
 * Rank the skills the user's evidence demonstrates, most-backed first (ties broken
 * alphabetically for a stable order), and keep the top `limit`. Each skill is counted once per
 * claim, so the count is distinct backing claims. Empty when nothing is tagged.
 */
export function deriveDemonstratedSkills(
  claims: Claim[],
  tagsByFile: TagsByFile,
  limit: number = TOP_SKILLS_LIMIT
): DemonstratedSkill[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const claim of claims) {
    for (const [key, display] of skillsForClaim(claim, tagsByFile)) {
      const entry = counts.get(key);
      if (entry) {
        entry.count += 1;
      } else {
        counts.set(key, { name: display, count: 1 });
      }
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, Math.max(0, limit))
    .map((e) => ({ name: e.name, backingClaimCount: e.count }));
}

/**
 * The claims whose evidence demonstrates the named skill (case-insensitive) — the filter behind a
 * skill tag. Identical predicate to the derivation, so its length equals the tag's
 * `backingClaimCount`.
 */
export function claimsForSkill(
  claims: Claim[],
  tagsByFile: TagsByFile,
  skillName: string
): Claim[] {
  const key = normalize(skillName);
  return claims.filter((claim) => skillsForClaim(claim, tagsByFile).has(key));
}

/**
 * Validate a raw `?skill=` value against the derived (shown) skills. Returns the canonical
 * display name when it matches one, else null — so only a skill actually shown as a tag can be an
 * active filter (never a URL-typed value that would return zero with no explanation, AC3).
 */
export function parseSkill(
  value: string | undefined,
  skills: DemonstratedSkill[]
): string | null {
  if (!value) {
    return null;
  }
  const key = normalize(value);
  const match = skills.find((s) => normalize(s.name) === key);
  return match ? match.name : null;
}
