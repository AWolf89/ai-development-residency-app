/**
 * Pure presentation helpers for a requirement's provenance badge. Shared by the
 * collapsed target-role card and the role overview so the "Framework / O*NET / Job
 * description" labels and tones stay in one place (and stay unit-testable).
 */
import type { TagTone } from "@/theme-tokens";

export type RequirementSourceTag = { label: string; tone: TagTone };

const REQUIREMENT_SOURCE: Record<string, RequirementSourceTag> = {
  framework: { label: "Framework", tone: "green" },
  onet: { label: "O*NET", tone: "blue" },
  job_description: { label: "Job description", tone: "gray" },
};

/** Fixed display order so the card's summary badges are deterministic. */
const SOURCE_ORDER = ["framework", "onet", "job_description"] as const;

/** The badge for one requirement source, or null for an unknown/absent source. */
export function requirementSourceTag(
  source: string | null | undefined
): RequirementSourceTag | null {
  if (!source) {
    return null;
  }
  return REQUIREMENT_SOURCE[source] ?? null;
}

/**
 * The distinct source badges present across a role's requirements, in a fixed
 * order — used for the collapsed card's summary (so it shows "Framework" once,
 * not once per requirement).
 */
export function summarizeRequirementSources(
  requirements: ReadonlyArray<{ source: string | null }>
): RequirementSourceTag[] {
  const present = new Set(
    requirements
      .map((r) => r.source)
      .filter((s): s is string => typeof s === "string" && s.length > 0)
  );
  return SOURCE_ORDER.filter((s) => present.has(s)).map(
    (s) => REQUIREMENT_SOURCE[s]
  );
}
