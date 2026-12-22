/**
 * Grounding for a brief entry (card 37.2, ADR-0039). Pure and dependency-free: it turns a
 * Zod-parsed `BriefEntryContent` from the model into the grounded content that will be stored,
 * dropping every note that is not backed by a citation. This is the deterministic checkpoint
 * between the stochastic model and the ledger (R3 §2 — validate structurally, never trust the
 * model), mirroring `groundProposal`.
 *
 * Rule: a note is kept only if it has non-empty `text` AND a non-empty `source` pointer into the
 * file. An uncited note is ungrounded and dropped — the brief shows only what the file actually
 * evidences. (The brief is never itself a citation source for a saved record; this keeps it honest
 * all the same.) The timeframe is a single optional note held to the same rule.
 */
import type { BriefEntryContent, BriefItem } from "./types";

function isGrounded(item: BriefItem): boolean {
  return item.text.trim().length > 0 && item.source.trim().length > 0;
}

function groundList(items: BriefItem[]): BriefItem[] {
  return items.filter(isGrounded).map((i) => ({
    text: i.text.trim(),
    source: i.source.trim(),
  }));
}

/** Drop every uncited note from a model entry, returning only grounded content. */
export function groundEntry(raw: BriefEntryContent): BriefEntryContent {
  const timeframe =
    raw.timeframe && isGrounded(raw.timeframe)
      ? { text: raw.timeframe.text.trim(), source: raw.timeframe.source.trim() }
      : null;
  return {
    facts: groundList(raw.facts),
    decisions: groundList(raw.decisions),
    people: groundList(raw.people),
    timeframe,
    openQuestions: groundList(raw.openQuestions),
  };
}

/** True when a grounded entry has no citable notes at all — nothing worth appending. */
export function isEntryEmpty(content: BriefEntryContent): boolean {
  return (
    content.facts.length === 0 &&
    content.decisions.length === 0 &&
    content.people.length === 0 &&
    content.timeframe === null &&
    content.openQuestions.length === 0
  );
}
