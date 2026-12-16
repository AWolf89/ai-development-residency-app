/**
 * Pure selection of the framework **skills** an interview record evidences (ADR-0037, AC6).
 *
 * An interview / self-reported record has no uploaded file, so it carries no file skill tags and
 * would sit under "Unfiled" in the competency facets. On accept we run the record's assembled text
 * through the SAME closed-RAG retrieval the File Analysis uses (ADR-0010/0020) to find the
 * `reference_items` its text matches — then this module keeps only the framework **skills** ones
 * (the single entity type `competenciesForClaim` rolls up). There is NO new reasoning and NO model
 * call: the match comes from retrieval, this is pure selection over its candidates.
 *
 * No IO, no `server-only` import — unit-tested with canned candidates (Humble Object, CLAUDE.md §3).
 * The thin boundary that runs the real retrieval + persists the rows lives in `record-reference-tags`.
 */
import type { Candidate } from "@/lib/file-analysis/types";
import { SKILL_ENTITY_TYPE } from "@/lib/demonstrated-skills/derive";

/** A framework skill a record evidences — enough to write a `record_reference_tags` row. */
export type RecordSkillTag = {
  /** The `reference_items` row id (the shared, closed-world vocabulary). */
  referenceItemId: string;
  /** Denormalised entity type (always `"skills"` here), stored for grouping/display. */
  entityType: string;
  /** The reference item's display name (for logging / display; not stored on the row). */
  name: string;
};

/**
 * Keep only the retrieved candidates that are framework **skills** (not duties, deliverables,
 * O*NET occupations, …), deduplicated by reference_item id (first-seen wins). This mirrors
 * `deriveDemonstratedSkills`' notion of a "skill", so an interview record is tagged with exactly
 * the entity type the competency rollup understands — anything else would never roll up anyway.
 * Returns an empty list when retrieval matched no skills (an honest "still Unfiled").
 */
export function selectSkillTags(candidates: Candidate[]): RecordSkillTag[] {
  const out: RecordSkillTag[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (candidate.entityType !== SKILL_ENTITY_TYPE) {
      continue;
    }
    if (seen.has(candidate.id)) {
      continue;
    }
    seen.add(candidate.id);
    out.push({
      referenceItemId: candidate.id,
      entityType: candidate.entityType,
      name: candidate.name,
    });
  }
  return out;
}

/** Map a selected skill tag + context to a `record_reference_tags` row (own-rows RLS). */
export function toRecordTagRow(
  tag: RecordSkillTag,
  ctx: { userId: string; recordId: string }
): {
  user_id: string;
  decision_record_id: string;
  reference_item_id: string;
  entity_type: string;
} {
  return {
    user_id: ctx.userId,
    decision_record_id: ctx.recordId,
    reference_item_id: tag.referenceItemId,
    entity_type: tag.entityType,
  };
}
