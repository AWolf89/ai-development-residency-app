/**
 * Grounding for a proposal (MVP 2 Phase 2). Pure and dependency-free: it turns a Zod-parsed
 * `ProposalOutput` from the model into the validated project + records the FSM will present,
 * dropping anything that is not safe to propose. This is the deterministic checkpoint between
 * the stochastic model and the HITL review (R3 §2: validate structurally, never trust the model).
 *
 * Rules:
 *   - A proposed **project** is kept only if it passes `validateProjectInput` (real name, valid
 *     ISO dates, start ≤ end). A malformed project is dropped to `null` rather than shown.
 *   - A proposed **record** is kept only if it carries a non-empty citation (`location`) AND
 *     passes `validateDecisionRecord`. A record with no supporting passage is ungrounded and
 *     dropped (AC2) — the model cannot assert evidence it did not cite.
 *   - `contribution` is passed through untouched (optional, never defaulted to "individual").
 *   - Provenance bounding (GF7, card #22): a record's `source` defaults to `artifact` (file-cited);
 *     a `self_reported` record — one whose phrasing leans on the person's spoken clarification
 *     answers rather than the cited passage — is never presented as a high-confidence file-grounded
 *     claim, so its confidence is capped below `high`. This keeps the propose step from introducing
 *     an overstatement (e.g. a spoken "personally wrote" over the document's "designed") as a
 *     confident, file-cited claim; the reviewer (ADR-0016) stays the downstream safety net.
 *
 * Reuses the exact validators the manual forms use, so a proposed save and a hand-typed save are
 * held to the same gate (Humble Object / DRY, CLAUDE.md §3).
 */
import { validateProjectInput } from "@/lib/projects/validation";
import { validateDecisionRecord } from "@/lib/decision-records/validation";
import type { ProposalOutput, ProposedProject, ProposedRecord } from "./types";

export type GroundedProposal = {
  project: ProposedProject | null;
  records: ProposedRecord[];
  /** How many model records were dropped as ungrounded/invalid (for logging + the UI note). */
  droppedRecords: number;
};

/** Ground one model proposal into the validated project + records to present for review. */
export function groundProposal(output: ProposalOutput): GroundedProposal {
  const project = groundProject(output.project);

  const records: ProposedRecord[] = [];
  let droppedRecords = 0;

  for (const record of output.records) {
    const grounded = groundRecord(record);
    if (grounded) {
      records.push(grounded);
    } else {
      droppedRecords += 1;
    }
  }

  return { project, records, droppedRecords };
}

/** Validate a model project; drop (→ null) if it is malformed. */
function groundProject(
  project: ProposalOutput["project"]
): ProposedProject | null {
  if (!project) {
    return null;
  }
  const result = validateProjectInput({
    name: project.name,
    organisation: project.organisation ?? null,
    summary: project.summary ?? null,
    startedOn: project.startedOn ?? null,
    endedOn: project.endedOn ?? null,
    status: "active",
  });
  if (!result.ok) {
    return null;
  }
  return {
    name: result.value.name,
    organisation: result.value.organisation,
    startedOn: result.value.startedOn,
    endedOn: result.value.endedOn,
    summary: result.value.summary,
  };
}

/** Validate one model record as an artifact-sourced record; drop if ungrounded or invalid. */
function groundRecord(
  record: ProposalOutput["records"][number]
): ProposedRecord | null {
  // Citation is mandatory: an evidence record with no supporting passage is not grounded (AC2).
  const location = record.location?.trim() ?? "";
  if (location.length === 0) {
    return null;
  }

  // Provenance (GF7): default an unspecified source to `artifact` — the record is anchored to the
  // uploaded file at `location`. A `self_reported` record leans on the person's spoken answers for
  // its (stronger) phrasing, so it must never read as a confident file-grounded claim.
  const source = record.source ?? "artifact";
  const confidence =
    source === "self_reported" && record.confidence === "high"
      ? "medium"
      : record.confidence;

  const result = validateDecisionRecord({
    title: record.title,
    situation: record.situation,
    cue: record.cue ?? "",
    decision: record.decision,
    why: record.why ?? "",
    outcome: record.outcome,
    source,
    isMetric: false,
    contribution: record.contribution ?? "",
  });
  if (!result.ok) {
    return null;
  }

  return {
    title: result.value.title,
    situation: result.value.situation,
    cue: result.value.cue ?? null,
    decision: result.value.decision,
    why: result.value.why ?? null,
    outcome: result.value.outcome,
    contribution: result.value.contribution ?? null,
    location,
    source: result.value.source,
    confidence,
  };
}
