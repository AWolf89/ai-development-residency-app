/**
 * Pure selector + presentation logic for the terminal PROJECT MAP (card 62, ADR-0035, ADR-0024).
 *
 * When a project run reaches `complete`, the wizard shows the whole-project "what to do next": the
 * four-category Gap Check (ADR-0024) plus the Investigation Queue, both derive-on-read and both
 * SCOPED to this project's own evidence (AC3). This module holds the two pure steps that scoping
 * needs — neither touches Supabase, React, or a model — so they are unit-tested with canned inputs
 * (Humble Object / Dependency Inversion, CLAUDE.md §3). No new table and no new model call (AC2/AC4):
 * the project map is a filtered projection of signals that already exist.
 *
 * Division of labour between the two halves:
 *  - The **Investigation Queue** is the project's own evidence integrity work, so it is filtered to
 *    the files / records / interview sessions the project owns (`scopeSignalsToProject`).
 *  - The **Gap Check** is a role-vs-evidence comparison (its verdicts are not a project's own data),
 *    so it is assembled per role (`assembleGapRows`) and shown alongside — it already reads across
 *    every file, which is exactly the cross-file synthesis the map wants.
 * Role-level unverified requirements are therefore carried by the Gap Check half and are dropped from
 * the project-scoped queue, so the same requirement is never surfaced twice.
 */
import type {
  InvestigationItem,
  InvestigationSignals,
} from "@/lib/investigations/types";
import { summarize, type GapSummary } from "@/lib/gap/presentation";
import type { GapVerdict } from "@/lib/gap/types";
import type { Citation } from "@/lib/rag/types";

/**
 * The identifiers of a project's own evidence, used to scope the terminal map (AC3). The server
 * collects these RLS-scoped; the scoping itself stays pure here. `recordIds` also covers claims,
 * because a claim's id is its backing decision record's id (ADR-0022), so a project record id matches
 * both an unsupported-claim signal and a missing-info claim reference.
 */
export type ProjectEvidenceScope = {
  /** Files assigned to the project. */
  fileIds: readonly string[];
  /** Decision records owned by the project (and, by id equality, its claims). */
  recordIds: readonly string[];
  /** Interview sessions anchored to the project (ADR-0021). */
  sessionIds: readonly string[];
};

/**
 * Keep only the signals that belong to the project's own evidence (AC3). Pure: the membership sets are
 * computed once and each signal list is filtered by the identifier it already carries. A signal whose
 * subject is not in scope is dropped; an empty scope yields an empty set of items (no false all-clear,
 * because the honest emptiness is then surfaced as the queue's own "nothing outstanding" state).
 *
 * Role requirements are intentionally excluded from the scoped queue: they are not a project's own
 * evidence and are instead presented by the Gap Check half of the map (see module header).
 */
export function scopeSignalsToProject(
  signals: InvestigationSignals,
  scope: ProjectEvidenceScope
): InvestigationSignals {
  const files = new Set(scope.fileIds);
  const records = new Set(scope.recordIds);
  const sessions = new Set(scope.sessionIds);

  return {
    // Carried by the Gap Check panel instead (never double-surfaced).
    unverifiedRequirements: [],
    overclaimFlags: signals.overclaimFlags.filter((f) =>
      records.has(f.decisionRecordId)
    ),
    reconciliation: signals.reconciliation.filter((r) => files.has(r.fileId)),
    unsupportedClaims: signals.unsupportedClaims.filter((c) =>
      records.has(c.recordId)
    ),
    missingInfo: signals.missingInfo.filter(
      (m) =>
        (m.decisionRecordId !== null && records.has(m.decisionRecordId)) ||
        (m.claimId !== null && records.has(m.claimId))
    ),
    unreviewedFiles: signals.unreviewedFiles.filter((f) => files.has(f.fileId)),
    unfinishedInterviews: signals.unfinishedInterviews.filter((s) =>
      sessions.has(s.sessionId)
    ),
  };
}

/** The minimal requirement shape the gap rows need (a subset of `RoleRequirementItem`). */
export type GapRequirementInput = {
  id: string;
  requirement_text: string;
};

/** The minimal assessment shape the gap rows need (a subset of `AssessmentItem`). */
export type GapAssessmentInput = {
  role_requirement_id: string;
  verdict: GapVerdict;
  citations: Citation[];
  rationale: string;
};

/** One requirement row of the project map's Gap Check table. `verdict` is null when not yet checked. */
export type ProjectGapRow = {
  requirementId: string;
  requirementText: string;
  verdict: GapVerdict | null;
  citations: Citation[];
  rationale: string;
};

/** The assembled Gap Check half of the project map (summary tiles + the per-requirement rows). */
export type ProjectGapView = {
  summary: GapSummary;
  rows: ProjectGapRow[];
  /** How many of the role's requirements have been assessed (for the "n of m checked" line). */
  assessedCount: number;
};

/**
 * Join a role's requirements with its stored gap assessments into display-ready rows, and summarise
 * the assessed ones into the four-category counts (ADR-0024). Pure mirror of the Gap Check page's
 * inline join, lifted here so the project map reuses it and it is unit-tested. An unassessed
 * requirement keeps a null verdict (rendered as "Not checked"); the summary counts only assessed rows,
 * so a thin project honestly shows few demonstrated and many unverified, never a false all-clear.
 */
export function assembleGapRows(
  requirements: readonly GapRequirementInput[],
  assessments: readonly GapAssessmentInput[]
): ProjectGapView {
  const byRequirement = new Map(
    assessments.map((a) => [a.role_requirement_id, a])
  );
  const rows: ProjectGapRow[] = requirements.map((req) => {
    const assessment = byRequirement.get(req.id);
    return {
      requirementId: req.id,
      requirementText: req.requirement_text,
      verdict: assessment?.verdict ?? null,
      citations: assessment?.citations ?? [],
      rationale: assessment?.rationale ?? "",
    };
  });
  const assessedVerdicts = rows
    .map((r) => r.verdict)
    .filter((v): v is GapVerdict => v !== null);
  return {
    summary: summarize(assessedVerdicts),
    rows,
    assessedCount: assessedVerdicts.length,
  };
}

/**
 * The whole terminal project map, serialisable so the server can hand it to the client wizard. `gap`
 * is null when the user has no target role to compare against (the panel then nudges them to add one).
 */
export type ProjectMap = {
  /** The project-scoped Investigation Queue, already prioritised and de-duplicated (AC1/AC3). */
  queue: InvestigationItem[];
  /** The Gap Check half, scoped to the user's active target role, or null when there is no role. */
  gap:
    | (ProjectGapView & {
        roleId: string;
        roleTitle: string;
        requirementCount: number;
      })
    | null;
};
