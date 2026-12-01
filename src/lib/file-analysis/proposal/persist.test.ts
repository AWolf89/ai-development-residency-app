import { describe, it, expect, vi } from "vitest";
import { persistProposal, type ProposalPersistDeps } from "./persist";
import type { ProposedProject, ProposedRecord } from "./types";
import type { ProjectNameRef } from "@/lib/projects/match";

/**
 * Unit tests for the single proposal writer (card 33 — stop duplicate projects). The whole persist
 * path is DI-driven, so these exercise it with injected fakes and no network: they assert WHICH
 * project id the records are stamped with, and whether a project row is created at all.
 */

const record: ProposedRecord = {
  title: "Shipped the redesign",
  situation: "The dashboard was slow.",
  cue: null,
  decision: "Rebuilt the data layer.",
  why: null,
  outcome: "Load time dropped by half.",
  contribution: null,
  location: "page 2, paragraph 3",
  confidence: "high",
};

const project: ProposedProject = {
  name: "Acme Redesign",
  organisation: null,
  startedOn: null,
  endedOn: null,
  summary: null,
};

/** Build fake deps that record their calls; `existingProjects` seeds `listProjects`. */
function makeDeps(existingProjects: ProjectNameRef[] = []) {
  const saveProject = vi.fn(async () => ({
    ok: true as const,
    projectId: "new-project-id",
  }));
  let n = 0;
  const saveDecisionRecord = vi.fn(async () => ({
    ok: true as const,
    recordId: `rec-${++n}`,
  }));
  const indexEvidence = vi.fn(async () => {});
  const linkEvidence = vi.fn(async () => {});
  const listProjects = vi.fn(async () => existingProjects);
  const deps: ProposalPersistDeps = {
    saveProject,
    saveDecisionRecord,
    indexEvidence,
    linkEvidence,
    listProjects,
  };
  return {
    deps,
    saveProject,
    saveDecisionRecord,
    indexEvidence,
    linkEvidence,
    listProjects,
  };
}

const base = { userId: "u1", fileId: "f1" };

describe("persistProposal — project reuse (card 33)", () => {
  it("inserts a new project when no existing name matches", async () => {
    const f = makeDeps([{ id: "other", name: "Unrelated" }]);
    const result = await persistProposal(f.deps, {
      ...base,
      project,
      records: [record],
    });

    expect(f.saveProject).toHaveBeenCalledOnce();
    expect(result.projectId).toBe("new-project-id");
    expect(f.saveDecisionRecord).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "new-project-id" })
    );
  });

  it("reuses an existing project with a matching name instead of inserting", async () => {
    const f = makeDeps([{ id: "existing-id", name: "acme  redesign" }]);
    const result = await persistProposal(f.deps, {
      ...base,
      project, // "Acme Redesign" — same name, different casing/spacing
      records: [record],
    });

    expect(f.saveProject).not.toHaveBeenCalled();
    expect(result.projectId).toBe("existing-id");
    expect(f.saveDecisionRecord).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "existing-id" })
    );
  });

  it("attaches to an explicitly chosen existing project without touching it", async () => {
    const f = makeDeps();
    const result = await persistProposal(f.deps, {
      ...base,
      project: null,
      existingProjectId: "chosen-id",
      records: [record],
    });

    expect(f.saveProject).not.toHaveBeenCalled();
    expect(f.listProjects).not.toHaveBeenCalled(); // no name-match needed
    expect(result.projectId).toBe("chosen-id");
    expect(f.saveDecisionRecord).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "chosen-id" })
    );
  });

  it("lets the chosen existing project win over a proposed project", async () => {
    const f = makeDeps();
    const result = await persistProposal(f.deps, {
      ...base,
      project,
      existingProjectId: "chosen-id",
      records: [record],
    });

    expect(f.saveProject).not.toHaveBeenCalled();
    expect(result.projectId).toBe("chosen-id");
  });

  it("saves records with no project when none is chosen or proposed", async () => {
    const f = makeDeps();
    const result = await persistProposal(f.deps, {
      ...base,
      project: null,
      records: [record],
    });

    expect(f.saveProject).not.toHaveBeenCalled();
    expect(result.projectId).toBeNull();
    expect(f.saveDecisionRecord).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: null })
    );
  });
});
