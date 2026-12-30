/**
 * Pure grouping + near-duplicate collapse for the Investigation Queue (F9). No IO and no
 * `server-only` import, so it is unit-tested with canned inputs (Humble Object, CLAUDE.md §3).
 *
 * Why: the flat queue turns every unproven requirement into its own line, so one pasted job
 * description can balloon into a dozen-plus items — a wall of tasks that reads as noise. This layer
 * folds items that share a `group` (e.g. all unverified requirements for one target role) into a
 * single entry and merges near-duplicate requirements (same `dedupeKey`) first, so the default view
 * stays short and actionable. It invents nothing: a group entry only ever stands for real items, and
 * an input with no groupable items passes straight through unchanged.
 */
import type { InvestigationItem } from "./types";

/**
 * The shared queue ordering: priority ascending, newest first within a priority, then stable by id.
 * Lives here (not in build.ts) so both the flat assembler and the collapsed view sort identically.
 * Returns a new array; the input is not mutated.
 */
export function sortQueue(items: InvestigationItem[]): InvestigationItem[] {
  return [...items].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const at = a.createdAt ?? "";
    const bt = b.createdAt ?? "";
    if (at !== bt) return at < bt ? 1 : -1; // newest first
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * Normalise a requirement label to a near-duplicate key: lower-cased, punctuation and extra
 * whitespace stripped. Two labels that differ only in case, spacing or punctuation ("SQL" vs
 * "sql.", "Git / GitHub" vs "git github") collapse to one investigation. Deliberately conservative —
 * it never reorders or stems words, so distinct requirements stay distinct.
 */
export function normalizeRequirementLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The newest `createdAt` among items (undefined when none carry one), for the group's sort key. */
function newestCreatedAt(items: InvestigationItem[]): string | undefined {
  const stamps = items
    .map((i) => i.createdAt)
    .filter((t): t is string => typeof t === "string");
  if (stamps.length === 0) return undefined;
  return stamps.reduce((max, t) => (t > max ? t : max));
}

/** Fold a bucket of 2+ grouped items (same `group.key`) into one summary entry. */
function makeGroupEntry(
  key: string,
  members: InvestigationItem[]
): InvestigationItem {
  const [first] = members;
  const label = first.group?.label ?? first.subjectLabel;
  const count = members.length;
  return {
    id: `group:${first.kind}:${key}`,
    kind: first.kind,
    title: `${count} requirements for ${label} aren’t verified yet`,
    detail:
      "Several requirements still need evidence — investigate them together for this role.",
    subjectLabel: label,
    // Every member of a role group shares the same role-level deep-link, so reuse it.
    action: first.action,
    priority: first.priority,
    createdAt: newestCreatedAt(members),
    group: first.group,
    groupCount: count,
  };
}

/**
 * The default, de-noised queue view (F9). Pipeline:
 *  1. Merge near-duplicates: within one `group.key`, items with a repeated `dedupeKey` collapse to
 *     their first occurrence (two requirements that reduce to the same text become one).
 *  2. Group: items sharing a `group.key` fold into a single entry — but a lone member stays itself,
 *     so a role with one open requirement reads naturally rather than as a "1 requirement" group.
 *  3. Pass through every ungrouped item untouched (conflicts, overclaims, files… never flood).
 *  4. Sort with the shared queue ordering.
 *
 * The result length is the honest size of the queue as shown — the dashboard count is derived from
 * this same function so the number and the list can never disagree.
 */
export function collapseQueue(items: InvestigationItem[]): InvestigationItem[] {
  // 1 — near-duplicate merge, scoped to within a group so unrelated kinds are never touched.
  const seen = new Set<string>();
  const deduped: InvestigationItem[] = [];
  for (const item of items) {
    if (item.group && item.dedupeKey) {
      const mergeKey = `${item.group.key}\u0000${item.dedupeKey}`;
      if (seen.has(mergeKey)) continue;
      seen.add(mergeKey);
    }
    deduped.push(item);
  }

  // 2/3 — bucket grouped items by key (insertion order preserved); pass the rest through.
  const buckets = new Map<string, InvestigationItem[]>();
  const passthrough: InvestigationItem[] = [];
  for (const item of deduped) {
    if (item.group) {
      const bucket = buckets.get(item.group.key);
      if (bucket) bucket.push(item);
      else buckets.set(item.group.key, [item]);
    } else {
      passthrough.push(item);
    }
  }

  const collapsed: InvestigationItem[] = [...passthrough];
  for (const [key, members] of buckets) {
    collapsed.push(
      members.length === 1 ? members[0] : makeGroupEntry(key, members)
    );
  }

  // 4 — one ordering for the flat and collapsed views alike.
  return sortQueue(collapsed);
}
