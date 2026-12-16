/**
 * Types for Top Demonstrated Skills (Foundation, build order 47). A derive-on-read projection
 * over data that already exists — the framework "skills" reference tags on a claim's supporting
 * files (ADR-0020) and the claims that own those files (ADR-0015/0022). There is NO per-user
 * skills table and NO stored state (ADR-0032 keeps the dashboard additive): every demonstrated
 * skill is recomputed from real evidence, so each one is backed by at least one claim. Pure data
 * shapes, free of Supabase and React, so the derivation (derive.ts) is unit-tested with canned
 * inputs (Humble Object, CLAUDE.md §3).
 */

/** How many skill tags the summary band shows (ranked by supporting evidence). */
export const TOP_SKILLS_LIMIT = 8;

/**
 * The file-tag shape the derivation needs — a structural subset of file-analysis' `FileTagView`,
 * redeclared here so the pure module stays free of the server-only query layer.
 */
export type SkillFileTag = { name: string; entityType: string };

/**
 * A user's saved reference tags grouped by the id of the source that carries them. Usually a file
 * id (as `getFileTagsByFile` returns them), but an interview / self-reported record's own tags are
 * keyed by its backing decision_record id (ADR-0037, AC6) and merged into the same map — the two
 * id spaces are disjoint uuids, and `skillsForClaim` reads a claim's files *and* its record id.
 */
export type TagsByFile = Record<string, SkillFileTag[]>;

/** A skill the user's evidence demonstrates, with how many of their claims back it. */
export type DemonstratedSkill = {
  /** The reference-item display name (e.g. "Stakeholder Management"). */
  name: string;
  /** Distinct claims whose supporting files carry this skill tag (always ≥ 1). */
  backingClaimCount: number;
};
