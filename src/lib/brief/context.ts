/**
 * Consuming the brief as read-only context (card 37.5, ADR-0039). Pure and DI-driven so it is
 * tested without IO. It PREFERS the persisted brief (the richer whole-project picture) and FALLS
 * BACK to the card-36 derive-on-read snapshot when no brief exists yet (resilience, ADR-0038 AC5) —
 * so a project that predates the brief, or one whose brief failed to build, still gets context.
 *
 * The brief is advisory context ONLY: it narrows questions and anchors identity. It is NEVER a
 * citation source — the grounding gate (`groundProposal`) is unchanged, and a saved record still
 * needs a real document citation. The brief copy fed to the prompt is capped (R3 §1).
 */
import { capBriefForPrompt } from "./assemble";

export type BriefContextSource = "brief" | "fallback" | "none";

export type ResolvedBriefContext = {
  source: BriefContextSource;
  context: string | null;
};

/**
 * Resolve the project-context block for a prompt. Tries the persisted brief first; on an empty /
 * absent / failed brief it tries the fallback loader; failing both, returns null so the step
 * proposes or asks on the file alone, exactly as the pre-brief flow did.
 */
export async function resolveBriefOrFallbackContext(args: {
  /** Best-effort read of the persisted, freshness-checked brief summary (null when none). */
  loadBriefSummary: () => Promise<string | null>;
  /** Best-effort derive-on-read fallback (card 36 `buildProjectContext`); null when none. */
  loadFallbackContext: () => Promise<string | null>;
  /** Character cap for the brief copy fed to the prompt. */
  maxChars?: number;
}): Promise<ResolvedBriefContext> {
  try {
    const brief = await args.loadBriefSummary();
    if (brief && brief.trim().length > 0) {
      return {
        source: "brief",
        context: capBriefForPrompt(brief, args.maxChars),
      };
    }
  } catch (err) {
    console.error(
      "brief context load failed; falling back to derive-on-read",
      err
    );
  }

  try {
    const fallback = await args.loadFallbackContext();
    if (fallback && fallback.trim().length > 0) {
      return { source: "fallback", context: fallback };
    }
  } catch (err) {
    console.error("fallback project-context load failed", err);
  }

  return { source: "none", context: null };
}
