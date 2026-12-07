/**
 * Pure per-claim skill derivation for the claims-panel chips (build order 53).
 *
 * The claims panel shows, on each claim card, a chip for every skill that claim proves — the same
 * framework "skills" reference tags (ADR-0020) that drive Top Demonstrated Skills (build order 47),
 * just scoped to a single claim. Clicking a chip filters the whole list to that skill (the server
 * narrows via `claimsForSkill`), so the chip a card shows and the claims the filter returns are the
 * same predicate. This is the Humble Object half of that card: no Supabase, no React, unit-tested
 * with canned inputs (CLAUDE.md §3).
 */
import type { Claim } from "@/lib/claims/types";
import type { TagsByFile } from "./types";
import { SKILL_ENTITY_TYPE } from "./derive";

/** Case/whitespace-insensitive key so the same skill from different files is counted once. */
function normalize(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * The distinct skills a single claim demonstrates — the "skills" tags on its supporting files, as a
 * list of display names (first-seen display name wins per skill), sorted alphabetically for a stable
 * chip order. Empty when the claim has no skill-tagged source files (AC3: that card shows no chips).
 * Identical predicate to `deriveDemonstratedSkills`/`claimsForSkill`, so a chip shown here always
 * filters to a non-empty list that includes this claim.
 */
export function skillsForClaim(claim: Claim, tagsByFile: TagsByFile): string[] {
  const byKey = new Map<string, string>();
  for (const fileId of claim.sourceFileIds) {
    for (const tag of tagsByFile[fileId] ?? []) {
      if (tag.entityType !== SKILL_ENTITY_TYPE) {
        continue;
      }
      const display = tag.name.trim();
      if (display.length === 0) {
        continue;
      }
      const key = normalize(display);
      if (!byKey.has(key)) {
        byKey.set(key, display);
      }
    }
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}
