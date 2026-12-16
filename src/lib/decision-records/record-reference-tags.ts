import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { retrieveCandidates } from "@/lib/file-analysis/pass";
import { defaultDeps as fileAnalysisDeps } from "@/lib/file-analysis/classifier";
import { getFileTagsByFile } from "@/lib/file-analysis/queries";
import {
  decisionRecordToEvidenceText,
  type DecisionRecordFields,
} from "./evidence-text";
import {
  selectSkillTags,
  toRecordTagRow,
  type RecordSkillTag,
} from "@/lib/interview/skill-tagging";
import type { SkillFileTag } from "@/lib/demonstrated-skills/types";

/**
 * The record-side mirror of File Analysis' `file_reference_tags` (ADR-0037, AC6). The thin,
 * `server-only` boundary (Humble Object, CLAUDE.md §3): it runs the real closed-RAG retrieval and
 * owns the Supabase reads/writes, while the selection logic it calls (`selectSkillTags`) is pure
 * and unit-tested. RLS scopes every row to the owner.
 *
 * `competenciesForClaim`/`skillsForClaim` read a claim's skills by its source ids — its files and
 * its own backing record id — so writing these rows (keyed by the decision_record id) is what lets
 * an interview answer populate the competency facets instead of only "Unfiled".
 */

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Find the framework **skills** a decision record's text evidences, using the SAME retrieval the
 * File Analysis uses (ADR-0010/0020) — no model call, no new reasoning. Pure selection
 * (`selectSkillTags`) over the retrieved candidates. Returns an empty list when nothing matches.
 */
export async function findRecordSkillTags(
  fields: DecisionRecordFields
): Promise<RecordSkillTag[]> {
  const text = decisionRecordToEvidenceText(fields);
  // retrieveCandidates uses only the reference retriever + reference_items lookup (not the model).
  const deps = fileAnalysisDeps();
  const candidates = await retrieveCandidates(text, deps);
  return selectSkillTags(candidates);
}

/**
 * Replace a record's reference tags with the given set (own-rows RLS). Replace semantics mirror
 * the file path and keep the write idempotent: re-tagging the same record converges to the same
 * rows, so a retry or a re-accept never duplicates. A no-op write (no tags) still clears stale rows.
 */
export async function saveRecordReferenceTags(
  supabase: ServerClient,
  params: { recordId: string; userId: string; tags: RecordSkillTag[] }
): Promise<void> {
  const del = await supabase
    .from("record_reference_tags")
    .delete()
    .eq("decision_record_id", params.recordId);
  if (del.error) {
    throw new Error(`clearing record tags failed: ${del.error.message}`);
  }
  if (params.tags.length > 0) {
    const rows = params.tags.map((tag) =>
      toRecordTagRow(tag, { userId: params.userId, recordId: params.recordId })
    );
    const ins = await supabase.from("record_reference_tags").insert(rows);
    if (ins.error) {
      throw new Error(`saving record tags failed: ${ins.error.message}`);
    }
  }
}

/**
 * Tag an accepted decision record with the framework skills its text evidences, and persist them.
 * The one call the interview's accept path makes (best-effort — the caller swallows failures so a
 * tagging error never fails the save). Composes the pure selection with the two side effects.
 */
export async function tagRecordWithFrameworkSkills(
  supabase: ServerClient,
  params: { recordId: string; userId: string; fields: DecisionRecordFields }
): Promise<void> {
  const tags = await findRecordSkillTags(params.fields);
  await saveRecordReferenceTags(supabase, {
    recordId: params.recordId,
    userId: params.userId,
    tags,
  });
}

type RecordTagRow = {
  decision_record_id: string;
  entity_type: string;
  reference_items: { name: string } | { name: string }[] | null;
};

/**
 * A user's saved record reference tags, grouped by decision_record id — the same shape as
 * `getFileTagsByFile`, so a page can merge the two into one `tagsByFile` map (file ids and record
 * ids are disjoint uuid keyspaces) that `skillsForClaim` reads by a claim's source + record id.
 * RLS scopes the rows to the owner; reference_items is shared read-only, joined for the name.
 */
export async function getRecordTagsByRecord(
  supabase: ServerClient
): Promise<Record<string, SkillFileTag[]>> {
  const { data } = await supabase
    .from("record_reference_tags")
    .select("decision_record_id, entity_type, reference_items ( name )");

  const byRecord: Record<string, SkillFileTag[]> = {};
  for (const row of (data ?? []) as RecordTagRow[]) {
    // A to-one embed can arrive as an object or a one-element array depending on the client.
    const ref = Array.isArray(row.reference_items)
      ? row.reference_items[0]
      : row.reference_items;
    const name = ref?.name;
    if (!name) continue;
    (byRecord[row.decision_record_id] ??= []).push({
      name,
      entityType: row.entity_type,
    });
  }
  return byRecord;
}

/**
 * All of a user's reference tags grouped by source id — file tags (keyed by file id) merged with
 * record tags (keyed by backing decision_record id) into one `tagsByFile` map. The two id spaces
 * are disjoint uuids, so a page passes the merged map straight to `skillsForClaim` /
 * `buildCompetenciesByClaim`, and an interview record's skills count toward its competencies and
 * demonstrated-skills exactly as a file's do (ADR-0037, AC6). RLS scopes both reads to the owner.
 */
export async function getTagsBySource(
  supabase: ServerClient
): Promise<Record<string, SkillFileTag[]>> {
  const [fileTags, recordTags] = await Promise.all([
    getFileTagsByFile(supabase),
    getRecordTagsByRecord(supabase),
  ]);
  // Spread is a safe merge: file ids and decision_record ids never collide.
  return { ...fileTags, ...recordTags };
}
