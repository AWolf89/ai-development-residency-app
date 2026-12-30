import { describe, it, expect } from "vitest";
import {
  collapseQueue,
  normalizeRequirementLabel,
  sortQueue,
} from "./grouping";
import { buildQueue } from "./build";
import { EMPTY_SIGNALS, type InvestigationItem } from "./types";

/** A requirement item as build.ts emits it — grouped by role, with a near-duplicate key. */
function reqItem(
  roleId: string,
  roleTitle: string,
  label: string,
  over: Partial<InvestigationItem> = {}
): InvestigationItem {
  return {
    id: `unverified_requirement:${label}`,
    kind: "unverified_requirement",
    title: `“${label}” isn’t verified yet`,
    detail: "Your evidence doesn’t yet cover this requirement.",
    subjectLabel: label,
    action: {
      label: "Investigate",
      href: `/dashboard/gap-check?role=${roleId}`,
    },
    priority: 40,
    createdAt: "2026-11-01",
    group: { key: roleId, label: roleTitle },
    dedupeKey: normalizeRequirementLabel(label),
    ...over,
  };
}

/** An ungrouped item (e.g. a claim with no evidence) — these never flood, so they pass through. */
function claimItem(n: number): InvestigationItem {
  return {
    id: `unsupported_claim:${n}`,
    kind: "unsupported_claim",
    title: `A claim has no supporting evidence`,
    detail: "Add a file or investigate so this claim can be defended.",
    subjectLabel: `Claim ${n}`,
    action: { label: "Open record", href: `/dashboard/decision-records/${n}` },
    priority: 30,
  };
}

describe("normalizeRequirementLabel", () => {
  it("ignores case, punctuation and extra whitespace", () => {
    expect(normalizeRequirementLabel("SQL")).toBe(
      normalizeRequirementLabel("sql.")
    );
    expect(normalizeRequirementLabel("Git / GitHub")).toBe(
      normalizeRequirementLabel("git github")
    );
    expect(normalizeRequirementLabel("  Data   Analysis  ")).toBe(
      "data analysis"
    );
  });

  it("keeps genuinely different requirements distinct (no stemming or reordering)", () => {
    expect(normalizeRequirementLabel("data analysis")).not.toBe(
      normalizeRequirementLabel("analysis of data")
    );
  });
});

describe("collapseQueue — passthrough and empty", () => {
  it("returns an empty list unchanged (invents nothing)", () => {
    expect(collapseQueue([])).toEqual([]);
  });

  it("passes ungrouped items through untouched", () => {
    const items = [claimItem(1), claimItem(2)];
    const collapsed = collapseQueue(items);
    expect(collapsed).toHaveLength(2);
    expect(collapsed.every((i) => i.groupCount === undefined)).toBe(true);
  });

  it("leaves a role with a single open requirement as a plain item, not a group", () => {
    const collapsed = collapseQueue([reqItem("role-1", "Senior PM", "SQL")]);
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0].groupCount).toBeUndefined();
    expect(collapsed[0].kind).toBe("unverified_requirement");
  });
});

describe("collapseQueue — grouping by role (F9)", () => {
  it("folds many requirements for one role into a single entry carrying the count", () => {
    const items = [
      reqItem("role-1", "Senior PM", "SQL"),
      reqItem("role-1", "Senior PM", "Python"),
      reqItem("role-1", "Senior PM", "Leadership"),
    ];
    const collapsed = collapseQueue(items);
    expect(collapsed).toHaveLength(1);
    const [group] = collapsed;
    expect(group.groupCount).toBe(3);
    expect(group.subjectLabel).toBe("Senior PM");
    expect(group.title).toMatch(/3 requirements for Senior PM/);
    // The group reuses the role-level gap-check deep-link.
    expect(group.action.href).toBe("/dashboard/gap-check?role=role-1");
  });

  it("keeps separate roles in separate groups (never merges across roles)", () => {
    const items = [
      reqItem("role-1", "Senior PM", "SQL"),
      reqItem("role-1", "Senior PM", "Python"),
      reqItem("role-2", "Designer", "Figma"),
      reqItem("role-2", "Designer", "Research"),
    ];
    const collapsed = collapseQueue(items);
    expect(collapsed).toHaveLength(2);
    expect(collapsed.map((i) => i.subjectLabel).sort()).toEqual([
      "Designer",
      "Senior PM",
    ]);
  });

  it("does not merge same-labelled requirements that belong to different roles", () => {
    const items = [
      reqItem("role-1", "Senior PM", "SQL"),
      reqItem("role-2", "Analyst", "SQL"),
    ];
    const collapsed = collapseQueue(items);
    // Two roles, one requirement each → two plain items, nothing collapsed.
    expect(collapsed).toHaveLength(2);
  });
});

describe("collapseQueue — near-duplicate merge (F9)", () => {
  it("collapses two requirements that reduce to the same investigation into one", () => {
    // BDD: two equivalent requirements for one role → a single entry.
    const items = [
      reqItem("role-1", "Senior PM", "SQL"),
      reqItem("role-1", "Senior PM", "sql."),
    ];
    const collapsed = collapseQueue(items);
    expect(collapsed).toHaveLength(1);
    // After the merge only one requirement remains for the role, so it reads as a single item.
    expect(collapsed[0].groupCount).toBeUndefined();
  });

  it("merges duplicates before counting the group", () => {
    const items = [
      reqItem("role-1", "Senior PM", "SQL"),
      reqItem("role-1", "Senior PM", "sql"),
      reqItem("role-1", "Senior PM", "Python"),
    ];
    const collapsed = collapseQueue(items);
    expect(collapsed).toHaveLength(1);
    // SQL/sql merge → the group stands for 2 distinct requirements, not 3.
    expect(collapsed[0].groupCount).toBe(2);
  });
});

describe("collapseQueue — ordering and mixed queues", () => {
  it("sorts the collapsed list with the shared queue ordering (integrity risks first)", () => {
    const items = [
      reqItem("role-1", "Senior PM", "SQL"),
      reqItem("role-1", "Senior PM", "Python"),
      claimItem(1), // priority 30 — integrity risk, sorts before the gap group (priority 40)
    ];
    const collapsed = collapseQueue(items);
    expect(collapsed.map((i) => i.kind)).toEqual([
      "unsupported_claim",
      "unverified_requirement",
    ]);
  });
});

describe("Investigation Queue — BDD: one JD does not flood the queue", () => {
  it("groups a dozen-plus requirements from one role plus two claims into a short list", () => {
    // Given a fresh account that pasted one JD (→ many requirements for one role) and saved two
    // claims with no evidence yet.
    const requirementLabels = [
      "SQL",
      "Python",
      "Stakeholder management",
      "Roadmapping",
      "A/B testing",
      "Data analysis",
      "Leadership",
      "User research",
      "Prioritisation",
      "Metrics",
      "Experimentation",
      "Communication",
      "Agile",
    ];
    const signals = {
      ...EMPTY_SIGNALS,
      unverifiedRequirements: requirementLabels.map((label, i) => ({
        requirementId: `req-${i}`,
        targetRoleId: "role-1",
        targetRoleTitle: "Senior Product Manager",
        label,
        verdict: "gap" as const,
        updatedAt: "2026-11-01",
      })),
      unsupportedClaims: [
        { recordId: "rec-1", title: "Led the migration" },
        { recordId: "rec-2", title: "Shipped the redesign" },
      ],
    };

    const flat = buildQueue(signals);
    expect(flat).toHaveLength(15); // 13 requirements + 2 claims — the old flat wall.

    const collapsed = collapseQueue(flat);
    // Then the queue groups the requirements by role: 1 role group + 2 claims = 3 entries.
    expect(collapsed).toHaveLength(3);
    // And does not present a flat list of a dozen-plus items.
    expect(collapsed.length).toBeLessThan(13);

    const group = collapsed.find((i) => i.kind === "unverified_requirement");
    expect(group?.groupCount).toBe(13);
    expect(group?.subjectLabel).toBe("Senior Product Manager");
  });
});

describe("sortQueue", () => {
  it("does not mutate its input", () => {
    const items = [claimItem(2), claimItem(1)];
    const copy = [...items];
    sortQueue(items);
    expect(items).toEqual(copy);
  });
});
