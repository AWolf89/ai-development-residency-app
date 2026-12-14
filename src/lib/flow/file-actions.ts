// Pure launch/label logic for the per-file "Build evidence" action and its covered indicator
// (card 56, ADR-0036). No React, no "use client", no Supabase — so the canonical flow-launch URL
// and the coverage wording are unit-tested in isolation (CLAUDE.md §3, Humble Object). The
// FileActions component is the thin boundary that renders these.

/**
 * The canonical URL that launches the single-file guided flow for one file (ADR-0036: building
 * evidence is an ACTION on a file). The flow page (`/dashboard/flow`) reads `?file=<id>`, starts a
 * run, and redirects to its stable `?run=<id>` — so this is the one entry point the "Build evidence"
 * button and any other single-file launcher share. The id is encoded defensively.
 */
export function buildEvidenceHref(fileId: string): string {
  return `/dashboard/flow?file=${encodeURIComponent(fileId)}`;
}

/**
 * The coverage label for a file in the Sources list and on the file detail page (AC4). A file is
 * "covered" once it has finished a guided-flow run; otherwise it reads as "Not started" so the list
 * stops looking like an endless to-do. Keeps the exact wording in one tested place.
 */
export function coverageLabel(covered: boolean): "Covered" | "Not started" {
  return covered ? "Covered" : "Not started";
}
