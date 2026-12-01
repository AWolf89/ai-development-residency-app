/**
 * Resolve a requirement's provenance label from its match results (AC6/AC7/AC8).
 *
 * Pure precedence chain: a Skills & Practices Framework match wins; otherwise an
 * O*NET match; otherwise the requirement is kept as pasted and labelled
 * "job_description". Mirrors the DB CHECK on role_requirements.source.
 */
import {
  matchFramework,
  matchOnet,
  type FrameworkItem,
  type ReferenceCandidate,
} from "./matching";

export type SourceLabel = "framework" | "onet" | "job_description";

export type ReferenceMatch = { id: string } | null;

export type ResolvedSource = {
  source: SourceLabel;
  referenceItemId: string | null;
};

export function resolveSource(opts: {
  frameworkMatch: ReferenceMatch;
  onetMatch: ReferenceMatch;
}): ResolvedSource {
  if (opts.frameworkMatch) {
    return { source: "framework", referenceItemId: opts.frameworkMatch.id };
  }
  if (opts.onetMatch) {
    return { source: "onet", referenceItemId: opts.onetMatch.id };
  }
  return { source: "job_description", referenceItemId: null };
}

/**
 * The full provenance decision for one requirement, as a single pure function
 * (card #20): a requirement is only ever labelled "framework" or "onet" when it
 * *genuinely* matches a reference item (recorded via `referenceItemId`); with no
 * real match it defaults to "job_description". Composing the two pure matchers
 * here keeps "derived from the pasted JD" separate from "matched to a reference
 * item", and makes the no-false-labels guarantee testable with canned inputs.
 *
 * Framework is checked first (the curated, tech-relevant set); the O*NET
 * candidates are only consulted when there is no framework match.
 */
export function resolveRequirementSource(opts: {
  requirement: string;
  frameworkItems: FrameworkItem[];
  onetCandidates: ReferenceCandidate[];
}): ResolvedSource {
  const frameworkMatch = matchFramework(opts.requirement, opts.frameworkItems);
  const onetMatch = frameworkMatch
    ? null
    : matchOnet(opts.requirement, opts.onetCandidates);
  return resolveSource({ frameworkMatch, onetMatch });
}
