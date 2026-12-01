/**
 * Pure near-duplicate flag merge for the Reviewer Agent Check (GF6, card #23). No IO and no
 * `server-only` import, so it is unit-tested with canned flag lists (Humble Object, CLAUDE.md §3).
 *
 * The reviewer runs four dimensions (support, accuracy, specificity, completeness) and the FSM
 * accumulates their flags into one list. Two dimensions routinely flag the SAME span (targetField)
 * for the same underlying concern — e.g. support "Unsupported claim" + accuracy "Possible
 * overstatement" on one phrase, or specificity "Too vague" + completeness "Missing detail" on one
 * outcome. Those near-duplicates overwhelm the user without adding information.
 *
 * This collapses flags that share a span AND an issue-group down to the single strongest flag,
 * while leaving genuinely distinct findings (a different span, or a different issue-group on the
 * same span) untouched. It is NOT the RAG near-duplicate matcher in `src/lib/dedupe` (that is a
 * cosine-similarity predicate over retrieved record chunks); the flags here are already-structured
 * in-memory objects, so the "same issue" call is a deterministic key, not an embedding distance.
 */
import type { FlagSeverity, ReviewDimension, ReviewFlag } from "./types";

/** The underlying concern a dimension speaks to; two dimensions in one group are near-duplicates. */
export type IssueGroup = "grounding" | "quality";

/**
 * Map a review dimension to its issue-group. `support` (no evidence) and `accuracy`
 * (overstatement) both judge the claim against the evidence — one grounding concern. `specificity`
 * (too vague) and `completeness` (missing detail) both judge how the record text reads — one
 * quality concern. A grounding flag and a quality flag on the same span are distinct findings.
 */
export function issueGroup(dimension: ReviewDimension): IssueGroup {
  return dimension === "support" || dimension === "accuracy"
    ? "grounding"
    : "quality";
}

/** Rank severities so the strongest survives a merge (serious > caution > info). */
const SEVERITY_RANK: Record<FlagSeverity, number> = {
  info: 0,
  caution: 1,
  serious: 2,
};

/**
 * Choose the flag to keep when two hit the same span + issue-group:
 *   1. higher severity (keep the strongest tier — acceptance criterion);
 *   2. then the one carrying citations (the grounded, more actionable flag);
 *   3. then the one seen first (stable — never reorders on a full tie).
 * Returns true when `candidate` should replace the `kept` flag.
 */
function isStronger(candidate: ReviewFlag, kept: ReviewFlag): boolean {
  const bySeverity =
    SEVERITY_RANK[candidate.severity] - SEVERITY_RANK[kept.severity];
  if (bySeverity !== 0) return bySeverity > 0;
  return candidate.citations.length > kept.citations.length;
}

/**
 * Collapse near-duplicate flags to a single strongest flag per (targetField, issue-group), keeping
 * distinct findings separate. Pure: returns a new array, never mutates the input or its flags, and
 * preserves the first-appearance order of the surviving groups.
 */
export function dedupeFlags(flags: ReviewFlag[]): ReviewFlag[] {
  const keyOf = (f: ReviewFlag) =>
    `${f.targetField}::${issueGroup(f.dimension)}`;
  const winners = new Map<string, ReviewFlag>();
  const order: string[] = [];

  for (const f of flags) {
    const key = keyOf(f);
    const kept = winners.get(key);
    if (!kept) {
      winners.set(key, f);
      order.push(key);
    } else if (isStronger(f, kept)) {
      winners.set(key, f);
    }
  }

  return order.map((key) => winners.get(key) as ReviewFlag);
}
