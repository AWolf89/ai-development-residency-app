/**
 * Pure project name-matching (card 33 — stop duplicate projects).
 *
 * The Auto-propose flow used to insert a new project for every approved proposal, so re-uploading a
 * file or spelling a project a little differently forked a brand-new project each time. The UI now
 * lets the user pick an existing project, and this is the server-side safety net: before inserting a
 * proposed project, reuse an existing one whose name matches after normalisation.
 *
 * Kept pure and dependency-free (CLAUDE.md §3 Humble Object) so the matching rule is unit-tested
 * with plain inputs — no Supabase, no network.
 */

/** A project the matcher can reuse — just the id and name it was saved under. */
export type ProjectNameRef = { id: string; name: string };

/**
 * Normalise a project name for comparison: trim, collapse internal whitespace, and lowercase. This
 * is comparison-only — the stored name keeps its original casing and spacing. Case and stray spaces
 * are the common ways the same project gets re-typed differently ("Acme Redesign" vs "acme  redesign").
 */
export function normalizeProjectName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Find an existing project whose name matches `name` after normalisation, or `null` when none does.
 * The first match wins (callers pass newest-first, so the most recent duplicate is reused). An
 * empty or whitespace-only name never matches — a blank is not a project.
 */
export function findMatchingProjectId(
  name: string,
  projects: ProjectNameRef[]
): string | null {
  const target = normalizeProjectName(name);
  if (target.length === 0) return null;
  const match = projects.find((p) => normalizeProjectName(p.name) === target);
  return match ? match.id : null;
}
