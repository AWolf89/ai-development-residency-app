/**
 * The single writer for an approved proposal (MVP 2 Phase 2). Pure and DI-driven: it depends on
 * the existing `saveProject` and `saveDecisionRecord` *functions* (Dependency Inversion), not on
 * Supabase, so the whole persist path is unit-tested with injected fakes and no network.
 *
 * This is the ONLY place a proposal is written, and it is reached ONLY from the FSM's `persisting`
 * state, which is reachable ONLY from `awaiting_proposal_review` on `approve` (machine.ts) — so a
 * proposal is never persisted without explicit user approval (AC3, ADR-0013 HITL isolation).
 *
 * It reuses the exact deterministic save paths the manual forms use, so a proposed save and a
 * hand-typed save create the same rows (project → records, each linked to the file at its cited
 * passage, each gaining a backing claim via `ensureClaim`) — no duplicated persistence logic.
 */
import type { SaveProjectParams, SaveProjectResult } from "@/lib/projects/save";
import type {
  SaveDecisionRecordParams,
  SaveResult,
} from "@/lib/decision-records/save";
import type { DecisionRecordFields } from "@/lib/decision-records/evidence-text";
import {
  findMatchingProjectId,
  type ProjectNameRef,
} from "@/lib/projects/match";
import type { ProposalResult, ProposedProject, ProposedRecord } from "./types";

/** A persist failure (validation or a repository error). Commands throw; they don't return codes. */
export class ProposalPersistError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProposalPersistError";
  }
}

/** The injected save seam — the real functions in production, fakes in tests. */
export type ProposalPersistDeps = {
  saveProject(params: SaveProjectParams): Promise<SaveProjectResult>;
  saveDecisionRecord(params: SaveDecisionRecordParams): Promise<SaveResult>;
  /**
   * List the user's existing projects (id + name) so a proposed project with the same name is
   * reused instead of inserted (card 33 — stop duplicate projects). Injected like the save seams;
   * the orchestrator binds the real RLS-scoped query, tests a fake. Called only when a NEW project
   * is proposed (not when the user picked an existing one).
   */
  listProjects(): Promise<ProjectNameRef[]>;
  /**
   * Index a saved record as searchable evidence so the Gap Check and Investigation can retrieve it
   * (GF4). Injected like the save seams; the orchestrator binds the real per-user indexer. Called
   * best-effort — the record is already written, so an indexing failure never fails the proposal,
   * mirroring the manual-form and interview save paths.
   */
  indexEvidence(params: {
    recordId: string;
    fields: DecisionRecordFields;
  }): Promise<void>;
  /**
   * Attach the file's cited passage as evidence to an EXISTING record (GF5, ADR-0029) — a plain
   * insert into `evidence_links`, so the existing claim gains this source. Unlike the record save's
   * `setEvidenceLink` (which replaces), this adds a link and never creates a new record/claim.
   */
  linkEvidence(params: {
    userId: string;
    decisionRecordId: string;
    fileId: string;
    location: string;
  }): Promise<void>;
};

/** A proposed duplicate the user chose to fold into an existing claim instead of creating anew. */
export type ProposalLink = {
  /** The existing record this file's passage is attached to. */
  existingRecordId: string;
  /** The cited passage in the file that backs the link. */
  location: string;
};

export type PersistProposalParams = {
  userId: string;
  fileId: string;
  project: ProposedProject | null;
  /**
   * The id of an EXISTING project the user chose to attach the records to (card 33). When set, the
   * records are stamped with this id and no project is created or modified — the existing project is
   * left untouched. `project` must be null in this case; if both are given, the existing id wins.
   */
  existingProjectId?: string | null;
  records: ProposedRecord[];
  /** Near-duplicates the user linked to existing claims instead of creating (GF5). */
  links?: ProposalLink[];
};

/** Map a proposed project onto the `ProjectInput`-shaped payload `saveProject` validates. */
function projectInput(project: ProposedProject) {
  return {
    name: project.name,
    organisation: project.organisation,
    summary: project.summary,
    startedOn: project.startedOn,
    endedOn: project.endedOn,
    status: "active" as const,
  };
}

/** The evidence-text fields for a proposed record (cue/why are blank-as-undefined, not null). */
function evidenceFields(record: ProposedRecord): DecisionRecordFields {
  return {
    title: record.title,
    situation: record.situation,
    cue: record.cue ?? undefined,
    decision: record.decision,
    why: record.why ?? undefined,
    outcome: record.outcome,
  };
}

/** Map a proposed record onto the `DecisionRecordInput`-shaped payload `saveDecisionRecord` validates. */
function recordInput(record: ProposedRecord) {
  return {
    title: record.title,
    situation: record.situation,
    cue: record.cue ?? "",
    decision: record.decision,
    why: record.why ?? "",
    outcome: record.outcome,
    // GF7 (card #22): honour the grounded provenance. A record is "artifact" (backed by the cited
    // file passage) unless grounding marked it "self_reported" because its phrasing leaned on the
    // person's spoken answers rather than the file. Defaults to "artifact" for older callers.
    source: record.source ?? "artifact",
    isMetric: false,
    contribution: record.contribution ?? "",
  };
}

/**
 * Persist an approved proposal: create the project (if one was proposed), then create each
 * evidence record linked to the file at its cited passage and stamped with the project id. Returns
 * the created ids. Any save failure throws `ProposalPersistError` so nothing is reported as saved
 * that was not.
 */
export async function persistProposal(
  deps: ProposalPersistDeps,
  params: PersistProposalParams
): Promise<ProposalResult> {
  let projectId: string | null = null;

  if (params.existingProjectId) {
    // The user attached the records to a project they already have. Reuse its id as-is and never
    // write to the project — editing it here would clobber the user's own project details.
    projectId = params.existingProjectId;
  } else if (params.project) {
    // A new project was proposed. Safety net (card 33): if its name matches an existing project,
    // reuse that one instead of inserting a duplicate — so a re-typed or re-uploaded project never
    // forks a second row. Only insert when nothing matches.
    const existing = findMatchingProjectId(
      params.project.name,
      await deps.listProjects()
    );
    if (existing) {
      projectId = existing;
    } else {
      const result = await deps.saveProject({
        userId: params.userId,
        input: projectInput(params.project),
      });
      if (!result.ok) {
        throw new ProposalPersistError(result.error);
      }
      projectId = result.projectId;
    }
  }

  const recordIds: string[] = [];
  for (const record of params.records) {
    const result = await deps.saveDecisionRecord({
      userId: params.userId,
      input: recordInput(record),
      fileId: params.fileId,
      location: record.location,
      projectId,
    });
    if (!result.ok) {
      throw new ProposalPersistError(result.error);
    }
    recordIds.push(result.recordId);

    // GF4: index the saved record as searchable evidence, so a newly proposed claim is found by
    // the Gap Check and Investigation instead of still reading "no evidence". Best-effort: the
    // record is already written, so an indexing failure must not fail (or roll back) the proposal.
    try {
      await deps.indexEvidence({
        recordId: result.recordId,
        fields: evidenceFields(record),
      });
    } catch (err) {
      console.error("evidence indexing failed for proposed record", err);
    }
  }

  // GF5: fold each near-duplicate the user chose into its existing claim instead of creating a
  // parallel fragment — attach this file's passage as evidence to that record. A link failure
  // throws, like a record save, so nothing is reported as linked that was not.
  const linkedRecordIds: string[] = [];
  for (const link of params.links ?? []) {
    await deps.linkEvidence({
      userId: params.userId,
      decisionRecordId: link.existingRecordId,
      fileId: params.fileId,
      location: link.location,
    });
    linkedRecordIds.push(link.existingRecordId);
  }

  return { projectId, recordIds, linkedRecordIds };
}
