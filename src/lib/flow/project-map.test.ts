import { describe, it, expect } from "vitest";
import {
  EMPTY_SIGNALS,
  type InvestigationSignals,
} from "@/lib/investigations/types";
import {
  scopeSignalsToProject,
  assembleGapRows,
  type ProjectEvidenceScope,
} from "./project-map";

/**
 * Card 62 (ADR-0035): the terminal project map's two pure steps. `scopeSignalsToProject` filters the
 * user-wide signals down to the project's own evidence (AC3); `assembleGapRows` joins a role's
 * requirements with its stored assessments and summarises them (ADR-0024). Both are canned-input unit
 * tests behind the server boundary (Humble Object, CLAUDE.md §3).
 */

const scope: ProjectEvidenceScope = {
  fileIds: ["f-in"],
  recordIds: ["r-in"],
  sessionIds: ["s-in"],
};

// A full signal set with one IN-scope and one OUT-of-scope signal of every kind the queue can scope.
const signals: InvestigationSignals = {
  unverifiedRequirements: [
    {
      requirementId: "req-1",
      targetRoleId: "role-1",
      targetRoleTitle: "Team Lead",
      label: "Lead a team",
      verdict: "unknown",
      updatedAt: "2026-12-10T00:00:00Z",
    },
  ],
  overclaimFlags: [
    {
      flagId: "of-in",
      decisionRecordId: "r-in",
      recordTitle: "In",
      message: "overstated",
      createdAt: "2026-12-10T00:00:00Z",
    },
    {
      flagId: "of-out",
      decisionRecordId: "r-out",
      recordTitle: "Out",
      message: "overstated",
      createdAt: "2026-12-10T00:00:00Z",
    },
  ],
  reconciliation: [
    {
      flagId: "rc-in",
      fileId: "f-in",
      fileName: "In.pdf",
      kind: "metric",
      message: "conflict",
      createdAt: "2026-12-10T00:00:00Z",
    },
    {
      flagId: "rc-out",
      fileId: "f-out",
      fileName: "Out.pdf",
      kind: "metric",
      message: "conflict",
      createdAt: "2026-12-10T00:00:00Z",
    },
  ],
  unsupportedClaims: [
    { recordId: "r-in", title: "In claim" },
    { recordId: "r-out", title: "Out claim" },
  ],
  missingInfo: [
    {
      itemId: "mi-rec",
      description: "by record",
      decisionRecordId: "r-in",
      claimId: null,
      roleRequirementId: null,
      createdAt: "2026-12-10T00:00:00Z",
    },
    {
      itemId: "mi-claim",
      description: "by claim",
      decisionRecordId: null,
      claimId: "r-in",
      roleRequirementId: null,
      createdAt: "2026-12-10T00:00:00Z",
    },
    {
      itemId: "mi-role",
      description: "by role only — not project evidence",
      decisionRecordId: null,
      claimId: null,
      roleRequirementId: "req-1",
      createdAt: "2026-12-10T00:00:00Z",
    },
  ],
  unreviewedFiles: [
    { fileId: "f-in", fileName: "In.pdf" },
    { fileId: "f-out", fileName: "Out.pdf" },
  ],
  unfinishedInterviews: [
    {
      sessionId: "s-in",
      title: "In interview",
      status: "active",
      updatedAt: "2026-12-10T00:00:00Z",
    },
    {
      sessionId: "s-out",
      title: "Out interview",
      status: "paused",
      updatedAt: "2026-12-10T00:00:00Z",
    },
  ],
};

describe("scopeSignalsToProject (card 62, AC3)", () => {
  it("keeps only signals whose subject belongs to the project's evidence", () => {
    const scoped = scopeSignalsToProject(signals, scope);

    expect(scoped.overclaimFlags.map((f) => f.flagId)).toEqual(["of-in"]);
    expect(scoped.reconciliation.map((r) => r.flagId)).toEqual(["rc-in"]);
    expect(scoped.unsupportedClaims.map((c) => c.recordId)).toEqual(["r-in"]);
    expect(scoped.unreviewedFiles.map((f) => f.fileId)).toEqual(["f-in"]);
    expect(scoped.unfinishedInterviews.map((s) => s.sessionId)).toEqual([
      "s-in",
    ]);
  });

  it("keeps missing-info items by record OR claim, dropping role-only ones", () => {
    const scoped = scopeSignalsToProject(signals, scope);
    expect(scoped.missingInfo.map((m) => m.itemId)).toEqual([
      "mi-rec",
      "mi-claim",
    ]);
  });

  it("drops role-level unverified requirements (the Gap Check half carries them)", () => {
    const scoped = scopeSignalsToProject(signals, scope);
    expect(scoped.unverifiedRequirements).toEqual([]);
  });

  it("an empty scope yields no project signals (honest emptiness, not a false all-clear)", () => {
    const scoped = scopeSignalsToProject(signals, {
      fileIds: [],
      recordIds: [],
      sessionIds: [],
    });
    expect(scoped).toEqual(EMPTY_SIGNALS);
  });
});

describe("assembleGapRows (card 62, ADR-0024)", () => {
  const requirements = [
    { id: "req-1", requirement_text: "Ship a feature" },
    { id: "req-2", requirement_text: "Mentor a junior" },
    { id: "req-3", requirement_text: "Run an incident" },
  ];
  const assessments = [
    {
      role_requirement_id: "req-1",
      verdict: "met" as const,
      citations: [],
      rationale: "",
    },
    {
      role_requirement_id: "req-2",
      verdict: "unknown" as const,
      citations: [],
      rationale: "nothing found",
    },
  ];

  it("joins each requirement with its assessment, leaving unassessed ones null", () => {
    const { rows } = assembleGapRows(requirements, assessments);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ requirementId: "req-1", verdict: "met" });
    expect(rows[1]).toMatchObject({
      requirementId: "req-2",
      verdict: "unknown",
      rationale: "nothing found",
    });
    expect(rows[2]).toMatchObject({ requirementId: "req-3", verdict: null });
  });

  it("summarises only the assessed requirements into the four categories", () => {
    const { summary, assessedCount } = assembleGapRows(
      requirements,
      assessments
    );
    expect(assessedCount).toBe(2);
    expect(summary.demonstrated).toBe(1); // req-1 met
    expect(summary.unverified).toBe(1); // req-2 unknown
    expect(summary.assessed).toBe(2);
  });

  it("a thin project (no assessments) honestly summarises to zeros, not an all-clear", () => {
    const { summary, assessedCount } = assembleGapRows(requirements, []);
    expect(assessedCount).toBe(0);
    expect(summary.demonstrated).toBe(0);
    expect(summary.assessed).toBe(0);
  });
});
