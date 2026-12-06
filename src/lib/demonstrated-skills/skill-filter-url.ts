/**
 * Pure URL building for the skill filter (build order 47). The skill filter lives in the URL
 * (`?skill=`) so it survives reload, is shareable, and lets the server pre-filter the claims list
 * — which is how the skill filter and the in-list competency facet combine (AC4). Both the skill
 * tags (summary band) and the active-filter banner (claims region) set the same param through
 * this one function, so there is a single, testable definition of the resulting URL. No React,
 * no router — just string → string (Humble Object, CLAUDE.md §3).
 */

/**
 * The URL for applying (or, with `skill === null`, clearing) a skill filter, preserving any other
 * query params already present. An empty/whitespace skill clears, like null.
 */
export function buildSkillUrl(
  pathname: string,
  currentSearch: string,
  skill: string | null
): string {
  const params = new URLSearchParams(currentSearch);
  if (skill === null || skill.trim() === "") {
    params.delete("skill");
  } else {
    params.set("skill", skill);
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
