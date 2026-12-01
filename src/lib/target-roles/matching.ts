/**
 * Deterministic, non-AI matching of a requirement to a reference item by name.
 *
 * Pure and unit-tested. Used for the Skills & Practices Framework (the small 453-row
 * set, matched in memory). It is a token-overlap heuristic, not semantic matching —
 * the Week-4 upgrade replaces it with embeddings; the interface stays the same.
 */

/** A reference item (Framework skill or O*NET row) a requirement may match. */
export type ReferenceCandidate = { id: string; name: string };

/** Back-compat alias — Framework items are plain reference candidates. */
export type FrameworkItem = ReferenceCandidate;

// A requirement must cover at least this share of a reference item's name words.
const MATCH_THRESHOLD = 0.6;

const STOPWORDS = new Set([
  "and",
  "the",
  "with",
  "for",
  "of",
  "to",
  "in",
  "or",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

/**
 * Pick a single significant search term (the longest usable token) from a
 * requirement, for the O*NET fallback's indexed name search. Returns null when
 * the requirement has no usable token. Pure so the repository boundary stays thin.
 */
export function pickOnetSearchTerm(requirement: string): string | null {
  const tokens = tokenize(requirement);
  if (tokens.length === 0) {
    return null;
  }
  return tokens.reduce((longest, t) =>
    t.length > longest.length ? t : longest
  );
}

/**
 * Core genuine-match test shared by the Framework and O*NET paths: the best
 * candidate whose *name* tokens are sufficiently covered by the requirement text,
 * or null when nothing clears the threshold. This is the single definition of a
 * "real reference match" — a substring hit is never enough (card #20). Pure, so
 * the provenance decision stays unit-testable with canned inputs.
 */
function bestNameCoverageMatch(
  requirement: string,
  candidates: ReferenceCandidate[]
): ReferenceCandidate | null {
  const reqTokens = new Set(tokenize(requirement));
  if (reqTokens.size === 0) {
    return null;
  }

  let best: ReferenceCandidate | null = null;
  let bestScore = 0;

  for (const candidate of candidates) {
    const nameTokens = tokenize(candidate.name);
    if (nameTokens.length === 0) {
      continue;
    }
    const matched = nameTokens.filter((t) => reqTokens.has(t)).length;
    const score = matched / nameTokens.length;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return bestScore >= MATCH_THRESHOLD ? best : null;
}

/**
 * Return the best framework item whose name is sufficiently covered by the
 * requirement text, or null when nothing clears the threshold.
 */
export function matchFramework(
  requirement: string,
  items: FrameworkItem[]
): FrameworkItem | null {
  return bestNameCoverageMatch(requirement, items);
}

/**
 * Return the best O*NET candidate genuinely matched to the requirement, or null.
 *
 * The repository fetches a handful of name-substring candidates (cheaply, via the
 * trigram index); this pure step decides whether any of them is a *genuine* match
 * by the same name-coverage threshold as the Framework path. A bare substring hit
 * (e.g. "communication" inside "Communications and Media") never clears it, so a
 * pasted-JD requirement with no real match falls through to `job_description`
 * instead of being mislabelled O*NET (card #20, AC2/AC3).
 */
export function matchOnet(
  requirement: string,
  candidates: ReferenceCandidate[]
): ReferenceCandidate | null {
  return bestNameCoverageMatch(requirement, candidates);
}
