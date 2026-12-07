/**
 * Pure presentation helpers for the Investigation Queue snapshot (build order 51).
 *
 * The dashboard's "Top investigations" rail shows each item's urgency as a text-bearing
 * badge. Urgency is banded from the item's numeric `priority` (KIND_PRIORITY, 10–70): the
 * integrity risks that sort first read High, evidence gaps read Med, and nudges read Low.
 * Kept pure (free of Supabase and React) so it is unit-tested with canned inputs.
 */
import type { TagTone } from "@/theme-tokens";

/** An urgency band for a queue item: a label plus the tag tone that renders it. */
export type PriorityBand = { label: string; tone: TagTone };

/**
 * Band an item's numeric priority into a human urgency label.
 * - `<= 30` — integrity risks (conflicts, overclaims, unsupported claims) → High
 * - `<= 55` — evidence gaps and link suggestions → Med
 * - otherwise — nudges (unreviewed files, unfinished interviews) → Low
 */
export function priorityBand(priority: number): PriorityBand {
  if (priority <= 30) {
    return { label: "High", tone: "orange" };
  }
  if (priority <= 55) {
    return { label: "Med", tone: "blue" };
  }
  return { label: "Low", tone: "gray" };
}
