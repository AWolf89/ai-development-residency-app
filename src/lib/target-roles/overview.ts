/**
 * Role Overview — resolve a saved target role to its Skills & Practices Framework
 * job-function and build a read-only detail view (Duties, Activities, Skills,
 * Deliverables, Milestones) from the already-loaded reference data.
 *
 * Pure logic + a repository interface (Dependency Inversion), so every branch is
 * unit-testable with an injected fake and no network (R3 §3, Humble Object). The
 * Supabase-backed implementation lives in repository.ts. See
 * docs/adr/0028-resolve-a-target-role-to-its-framework-job-function-for-the-overview.md.
 */
import type { FrameworkRoleCandidate } from "./occupation";

/** A requirement must cover at least this share of a candidate's name words to be a fuzzy suggestion. */
const FUZZY_THRESHOLD = 0.6;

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

/** One item shown in an overview section: the framework entry's name and (where present) its description. */
export type RoleOverviewItem = { name: string; description: string | null };

export type RoleOverviewSections = {
  duties: RoleOverviewItem[];
  activities: RoleOverviewItem[];
  skills: RoleOverviewItem[];
  deliverables: RoleOverviewItem[];
  milestones: RoleOverviewItem[];
};

/** A framework job-function a role resolved to. */
export type ResolvedJobFunction = { name: string; code: string };

/**
 * The outcome of resolving a role to a framework job-function:
 * - `linked`     — matched directly (stored code) or by an exact title/alias match.
 * - `suggested`  — a fuzzy near-miss; the UI must confirm before treating it as linked.
 * - `none`       — no match; the caller falls back to the role's saved requirements.
 */
export type ResolveResult =
  | { kind: "linked"; jobFunction: ResolvedJobFunction }
  | { kind: "suggested"; jobFunction: ResolvedJobFunction }
  | { kind: "none" };

/** The role fields the resolver needs (kept minimal so it stays pure/testable). */
export type ResolvableRole = {
  title: string;
  sourceOccupationCode: string | null;
};

function toResolved(candidate: FrameworkRoleCandidate): ResolvedJobFunction {
  return { name: candidate.name, code: candidate.code };
}

/**
 * Resolve a role to a framework job-function. Precedence: a stored
 * `source_occupation_code` → an exact (case-insensitive) title/alias match →
 * a fuzzy near-miss (`suggested`) → `none`. Pure and deterministic.
 */
export function resolveRoleJobFunction(
  role: ResolvableRole,
  jobFunctions: FrameworkRoleCandidate[]
): ResolveResult {
  // 1. Stored link wins.
  if (role.sourceOccupationCode) {
    const byCode = jobFunctions.find(
      (jf) => jf.code === role.sourceOccupationCode
    );
    if (byCode) {
      return { kind: "linked", jobFunction: toResolved(byCode) };
    }
  }

  const title = role.title.trim().toLowerCase();
  if (title.length === 0) {
    return { kind: "none" };
  }

  // 2. Exact, case-insensitive match on name or any alias.
  for (const jf of jobFunctions) {
    if (jf.name.trim().toLowerCase() === title) {
      return { kind: "linked", jobFunction: toResolved(jf) };
    }
    if (jf.aliases.some((a) => a.trim().toLowerCase() === title)) {
      return { kind: "linked", jobFunction: toResolved(jf) };
    }
  }

  // 3. Fuzzy near-miss: best token-overlap over name + aliases, ties broken by name.
  const titleTokens = new Set(tokenize(title));
  let best: FrameworkRoleCandidate | null = null;
  let bestScore = -1;
  for (const jf of jobFunctions) {
    const score = fuzzyScore(titleTokens, jf);
    if (
      score > bestScore ||
      (score === bestScore &&
        best !== null &&
        jf.name.localeCompare(best.name) < 0)
    ) {
      bestScore = score;
      best = jf;
    }
  }

  if (best && bestScore >= FUZZY_THRESHOLD) {
    return { kind: "suggested", jobFunction: toResolved(best) };
  }
  return { kind: "none" };
}

/** Best coverage of the candidate's name or an alias by the title's tokens (0..1). */
function fuzzyScore(
  titleTokens: Set<string>,
  candidate: FrameworkRoleCandidate
): number {
  const names = [candidate.name, ...candidate.aliases];
  let best = 0;
  for (const name of names) {
    const nameTokens = tokenize(name);
    if (nameTokens.length === 0) {
      continue;
    }
    const matched = nameTokens.filter((t) => titleTokens.has(t)).length;
    const score = matched / nameTokens.length;
    if (score > best) {
      best = score;
    }
  }
  return best;
}

/** A `{slug,label}` relation entry on a framework job-function payload. */
export type RelationEntry = { slug: string; label: string };

/** Parse a job-function payload field into well-formed `{slug,label}` entries. */
export function parseRelationEntries(value: unknown): RelationEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const out: RelationEntry[] = [];
  for (const entry of value) {
    if (entry && typeof entry === "object" && "slug" in entry) {
      const slug = (entry as { slug: unknown }).slug;
      const label = (entry as { label?: unknown }).label;
      if (typeof slug === "string" && slug.trim().length > 0) {
        out.push({
          slug: slug.trim(),
          label: typeof label === "string" ? label.trim() : "",
        });
      }
    }
  }
  return out;
}

/** A hydrated reference row (name + full framework payload) keyed by slug. */
export type ReferenceRow = {
  slug: string;
  name: string;
  payload: Record<string, unknown>;
};

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

/**
 * Build one overview section: for each entry (in order), take the hydrated row's
 * name and its description from `descriptionField` (null when the entity type has
 * none). Entries with no hydrated row are omitted; names are de-duplicated
 * case-insensitively.
 */
export function buildSection(
  entries: RelationEntry[],
  rows: Map<string, ReferenceRow>,
  descriptionField: string | null
): RoleOverviewItem[] {
  const out: RoleOverviewItem[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const row = rows.get(entry.slug);
    if (!row) {
      continue;
    }
    const key = row.name.trim().toLowerCase();
    if (key.length === 0 || seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push({
      name: row.name,
      description: descriptionField
        ? stringOrNull(row.payload[descriptionField])
        : null,
    });
  }
  return out;
}

/** The five overview sections: which job-function field feeds each, and where its descriptions live. */
export const OVERVIEW_SECTIONS = [
  {
    key: "duties",
    field: "Associated Duties",
    entityType: "duties",
    descriptionField: "Duty Description",
  },
  {
    key: "activities",
    field: "Required Activities",
    entityType: "activities",
    descriptionField: "Activity Description",
  },
  {
    key: "skills",
    field: "Skills Required for the Role",
    entityType: "skills",
    descriptionField: null,
  },
  {
    key: "deliverables",
    field: "Responsible Deliverables",
    entityType: "deliverables",
    descriptionField: "Deliverable Description",
  },
  {
    key: "milestones",
    field: "Milestones",
    entityType: "milestones",
    descriptionField: "Milestone Description",
  },
] as const satisfies ReadonlyArray<{
  key: keyof RoleOverviewSections;
  field: string;
  entityType: string;
  descriptionField: string | null;
}>;

/** Data boundary for the overview: fetch framework rows and persist a confirmed link. */
export interface OverviewRepository {
  /** All framework job-functions (name + aliases + slug) for resolution. */
  getJobFunctions(): Promise<FrameworkRoleCandidate[]>;
  /** One job-function's raw payload (its relation fields), or null if absent. */
  getJobFunctionPayload(code: string): Promise<Record<string, unknown> | null>;
  /** Hydrate the given entity-type slugs into reference rows, keyed by slug. */
  hydrate(
    entityType: string,
    slugs: string[]
  ): Promise<Map<string, ReferenceRow>>;
  /** Persist a confirmed job-function link on a role (RLS-scoped; naturally idempotent). */
  persistJobFunctionCode(roleId: string, code: string): Promise<void>;
}

/** The framework portion of a role overview (the caller renders saved requirements alongside). */
export type FrameworkOverview =
  | {
      kind: "linked";
      jobFunction: ResolvedJobFunction;
      sections: RoleOverviewSections;
    }
  | { kind: "suggested"; jobFunction: ResolvedJobFunction }
  | { kind: "none" };

/**
 * Resolve a role and, when linked, hydrate its five framework sections. A
 * `suggested` result carries no sections (the UI must confirm first); a role with
 * no match — or a linked job-function whose payload is missing — returns `none`.
 */
export async function buildFrameworkOverview(
  repo: OverviewRepository,
  role: ResolvableRole
): Promise<FrameworkOverview> {
  const jobFunctions = await repo.getJobFunctions();
  const resolved = resolveRoleJobFunction(role, jobFunctions);

  if (resolved.kind === "none") {
    return { kind: "none" };
  }
  if (resolved.kind === "suggested") {
    return { kind: "suggested", jobFunction: resolved.jobFunction };
  }

  const payload = await repo.getJobFunctionPayload(resolved.jobFunction.code);
  if (!payload) {
    return { kind: "none" };
  }

  const built = await Promise.all(
    OVERVIEW_SECTIONS.map(async (section) => {
      const entries = parseRelationEntries(payload[section.field]);
      const rows = await repo.hydrate(
        section.entityType,
        entries.map((e) => e.slug)
      );
      return [
        section.key,
        buildSection(entries, rows, section.descriptionField),
      ] as const;
    })
  );

  const sections = Object.fromEntries(built) as RoleOverviewSections;
  return { kind: "linked", jobFunction: resolved.jobFunction, sections };
}

/**
 * Persist a user-confirmed job-function link on a role (the HITL accept side
 * effect). Validates server-side that `code` names a real framework job-function
 * before writing (ADR-0028 / security F1) — the client-supplied value is never
 * trusted. Returns false without writing when the code is unrecognised. Naturally
 * idempotent: re-confirming the same link is a no-op overwrite.
 */
export async function confirmJobFunction(
  repo: OverviewRepository,
  roleId: string,
  code: string
): Promise<boolean> {
  const payload = await repo.getJobFunctionPayload(code);
  if (!payload) {
    return false;
  }
  await repo.persistJobFunctionCode(roleId, code);
  return true;
}
