/**
 * Pure shaping for the dashboard claims-panel preview (ADR-0033, card #50).
 *
 * The claims panel shows a short, scannable preview of the (facet-filtered) claims with a
 * "See all N" control and a "+ N more claims — <titles>" footer, instead of the full list.
 * Shaping that preview — which claims to show, how many are hidden, and the titles label for
 * the footer — is a pure function so it is unit-tested with canned inputs (Humble Object,
 * CLAUDE.md §3); the component only toggles expanded/collapsed.
 */

/** How many claims the panel shows before the "See all" control (matches the mockup). */
export const CLAIMS_PREVIEW_LIMIT = 5;

/** How many hidden titles the "+ N more" footer names before it elides with an ellipsis. */
export const CLAIMS_PREVIEW_MAX_NAMES = 4;

export type ClaimsPreview<T> = {
  /** The claims to render while collapsed (at most `limit`). */
  shown: T[];
  /** How many claims are hidden behind the "See all" control. */
  hiddenCount: number;
  /** A short "Title A, Title B, …" label of the hidden claims, for the footer (empty if none). */
  hiddenLabel: string;
};

/**
 * Split a list of claims into the preview `shown` slice and a summary of the rest. `limit <= 0`
 * hides nothing (shows all). The `hiddenLabel` names up to `maxNames` hidden titles, eliding
 * with "…" when there are more.
 */
export function buildClaimsPreview<T extends { title: string }>(
  items: T[],
  limit: number = CLAIMS_PREVIEW_LIMIT,
  maxNames: number = CLAIMS_PREVIEW_MAX_NAMES
): ClaimsPreview<T> {
  const safeLimit = limit > 0 ? limit : items.length;
  const shown = items.slice(0, safeLimit);
  const hidden = items.slice(safeLimit);
  const names = hidden
    .slice(0, Math.max(0, maxNames))
    .map((item) => item.title);
  const hiddenLabel =
    hidden.length > names.length ? `${names.join(", ")}…` : names.join(", ");
  return { shown, hiddenCount: hidden.length, hiddenLabel };
}
