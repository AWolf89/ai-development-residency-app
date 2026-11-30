import { describe, it, expect } from "vitest";
import type { FrameworkRoleCandidate } from "./occupation";
import {
  resolveRoleJobFunction,
  parseRelationEntries,
  buildSection,
  buildFrameworkOverview,
  confirmJobFunction,
  type OverviewRepository,
  type ReferenceRow,
} from "./overview";

const JOB_FUNCTIONS: FrameworkRoleCandidate[] = [
  {
    id: "jf-pm",
    name: "Product Manager",
    code: "product-manager",
    aliases: ["Product Owner", "PM"],
  },
  {
    id: "jf-ux",
    name: "UX Designer",
    code: "ux-designer",
    aliases: ["Product Designer"],
  },
  {
    id: "jf-proj",
    name: "Project Manager",
    code: "project-manager",
    aliases: [],
  },
];

describe("resolveRoleJobFunction", () => {
  it("resolves to the job-function when a stored source_occupation_code matches (AC1)", () => {
    const result = resolveRoleJobFunction(
      { title: "Anything at all", sourceOccupationCode: "product-manager" },
      JOB_FUNCTIONS
    );
    expect(result).toEqual({
      kind: "linked",
      jobFunction: { name: "Product Manager", code: "product-manager" },
    });
  });

  it("resolves by an exact, case-insensitive title match when there is no stored link (AC2)", () => {
    const result = resolveRoleJobFunction(
      { title: "product MANAGER", sourceOccupationCode: null },
      JOB_FUNCTIONS
    );
    expect(result).toEqual({
      kind: "linked",
      jobFunction: { name: "Product Manager", code: "product-manager" },
    });
  });

  it("resolves by an exact alias match (AC3)", () => {
    const result = resolveRoleJobFunction(
      { title: "product owner", sourceOccupationCode: null },
      JOB_FUNCTIONS
    );
    expect(result).toEqual({
      kind: "linked",
      jobFunction: { name: "Product Manager", code: "product-manager" },
    });
  });

  it("suggests the closest job-function for a near-miss title (AC4 / confirm gate)", () => {
    const result = resolveRoleJobFunction(
      { title: "Sr. Product Manager", sourceOccupationCode: null },
      JOB_FUNCTIONS
    );
    expect(result).toEqual({
      kind: "suggested",
      jobFunction: { name: "Product Manager", code: "product-manager" },
    });
  });

  it("returns none for a blank title with no stored link", () => {
    expect(
      resolveRoleJobFunction(
        { title: "   ", sourceOccupationCode: null },
        JOB_FUNCTIONS
      )
    ).toEqual({ kind: "none" });
  });

  it("returns none when nothing clears the threshold (AC4 fallback)", () => {
    const result = resolveRoleJobFunction(
      { title: "Marine Biologist", sourceOccupationCode: null },
      JOB_FUNCTIONS
    );
    expect(result).toEqual({ kind: "none" });
  });

  it("prefers an exact match over a fuzzy suggestion (precedence)", () => {
    // "Project Manager" matches project-manager exactly; it only partially
    // overlaps "Product Manager", so the exact match must win.
    const result = resolveRoleJobFunction(
      { title: "Project Manager", sourceOccupationCode: null },
      JOB_FUNCTIONS
    );
    expect(result).toEqual({
      kind: "linked",
      jobFunction: { name: "Project Manager", code: "project-manager" },
    });
  });

  it("breaks a fuzzy tie deterministically (stable pick)", () => {
    const tied: FrameworkRoleCandidate[] = [
      { id: "a", name: "Product", code: "product", aliases: [] },
      { id: "b", name: "Manager", code: "manager", aliases: [] },
    ];
    // "Product Manager" covers each single-token name fully (tie at 1.0);
    // the name that sorts first ("Manager") is chosen, both times.
    const once = resolveRoleJobFunction(
      { title: "Product Manager", sourceOccupationCode: null },
      tied
    );
    const again = resolveRoleJobFunction(
      { title: "Product Manager", sourceOccupationCode: null },
      [...tied].reverse()
    );
    expect(once).toEqual({
      kind: "suggested",
      jobFunction: { name: "Manager", code: "manager" },
    });
    expect(again).toEqual(once);
  });
});

describe("parseRelationEntries", () => {
  it("keeps well-formed {slug,label} entries in order", () => {
    expect(
      parseRelationEntries([
        { slug: "a", label: "A" },
        { slug: "b", label: "B" },
      ])
    ).toEqual([
      { slug: "a", label: "A" },
      { slug: "b", label: "B" },
    ]);
  });

  it("ignores malformed entries and non-arrays", () => {
    expect(
      parseRelationEntries([
        { label: "no slug" },
        "x",
        { slug: "c", label: "C" },
      ])
    ).toEqual([{ slug: "c", label: "C" }]);
    expect(parseRelationEntries(undefined)).toEqual([]);
    expect(parseRelationEntries(null)).toEqual([]);
  });

  it("defaults the label to an empty string when a valid slug has none", () => {
    expect(parseRelationEntries([{ slug: "d" }])).toEqual([
      { slug: "d", label: "" },
    ]);
  });
});

describe("buildSection", () => {
  const rows = new Map<string, ReferenceRow>([
    [
      "vision-boards",
      {
        slug: "vision-boards",
        name: "Vision Boards",
        payload: { "Deliverable Description": "A vision board is a snapshot." },
      },
    ],
  ]);

  it("hydrates label + description from reference rows (AC5)", () => {
    const section = buildSection(
      [
        { slug: "vision-boards", label: "Vision Boards" },
        { slug: "missing", label: "Missing" },
      ],
      rows,
      "Deliverable Description"
    );
    // The missing slug is omitted; the present one carries its description.
    expect(section).toEqual([
      { name: "Vision Boards", description: "A vision board is a snapshot." },
    ]);
  });

  it("yields a null description when the description field is missing from the payload", () => {
    const section = buildSection(
      [{ slug: "vision-boards", label: "Vision Boards" }],
      new Map<string, ReferenceRow>([
        [
          "vision-boards",
          { slug: "vision-boards", name: "Vision Boards", payload: {} },
        ],
      ]),
      "Deliverable Description"
    );
    expect(section).toEqual([{ name: "Vision Boards", description: null }]);
  });

  it("omits a hydrated row whose name is blank", () => {
    const section = buildSection(
      [{ slug: "blank", label: "Blank" }],
      new Map<string, ReferenceRow>([
        ["blank", { slug: "blank", name: "   ", payload: {} }],
      ]),
      null
    );
    expect(section).toEqual([]);
  });

  it("de-duplicates by name, case-insensitively (AC6)", () => {
    const dupeRows = new Map<string, ReferenceRow>([
      ["a", { slug: "a", name: "Prioritization", payload: {} }],
      ["b", { slug: "b", name: "prioritization", payload: {} }],
    ]);
    const section = buildSection(
      [
        { slug: "a", label: "Prioritization" },
        { slug: "b", label: "prioritization" },
      ],
      dupeRows,
      null
    );
    expect(section).toEqual([{ name: "Prioritization", description: null }]);
  });

  it("yields a null description when the section has no description field (skills)", () => {
    const skillRows = new Map<string, ReferenceRow>([
      [
        "interviewing",
        {
          slug: "interviewing",
          name: "Interviewing",
          payload: { "Example of the Skill": "x" },
        },
      ],
    ]);
    const section = buildSection(
      [{ slug: "interviewing", label: "Interviewing" }],
      skillRows,
      null
    );
    expect(section).toEqual([{ name: "Interviewing", description: null }]);
  });
});

/** In-memory OverviewRepository for integration tests (Rule 1: no DB, no network). */
class FakeOverviewRepository implements OverviewRepository {
  readonly persisted = new Map<string, string>();
  hydrateCalls = 0;
  constructor(
    private readonly opts: {
      jobFunctions: FrameworkRoleCandidate[];
      payloads: Record<string, Record<string, unknown> | undefined>;
      rows: Record<string, Record<string, ReferenceRow>>;
    }
  ) {}
  async getJobFunctions() {
    return this.opts.jobFunctions;
  }
  async getJobFunctionPayload(code: string) {
    return this.opts.payloads[code] ?? null;
  }
  async hydrate(entityType: string, slugs: string[]) {
    this.hydrateCalls += 1;
    const all = this.opts.rows[entityType] ?? {};
    const map = new Map<string, ReferenceRow>();
    for (const slug of slugs) {
      if (all[slug]) map.set(slug, all[slug]);
    }
    return map;
  }
  async persistJobFunctionCode(roleId: string, code: string) {
    this.persisted.set(roleId, code);
  }
}

function pmPayload(): Record<string, unknown> {
  return {
    "Associated Duties": [
      { slug: "product-management", label: "Product Management" },
    ],
    "Required Activities": [
      { slug: "strategy-definition", label: "Strategy Definition" },
    ],
    "Skills Required for the Role": [
      { slug: "prioritization", label: "Prioritization" },
    ],
    "Responsible Deliverables": [
      { slug: "vision-boards", label: "Vision Boards" },
    ],
    Milestones: [
      { slug: "continuous-discovery", label: "Continuous Discovery" },
    ],
  };
}

function pmRows(): Record<string, Record<string, ReferenceRow>> {
  return {
    duties: {
      "product-management": {
        slug: "product-management",
        name: "Product Management",
        payload: { "Duty Description": "Own the product." },
      },
    },
    activities: {
      "strategy-definition": {
        slug: "strategy-definition",
        name: "Strategy Definition",
        payload: { "Activity Description": "Define the strategy." },
      },
    },
    skills: {
      prioritization: {
        slug: "prioritization",
        name: "Prioritization",
        payload: { "Example of the Skill": "Rank the backlog." },
      },
    },
    deliverables: {
      "vision-boards": {
        slug: "vision-boards",
        name: "Vision Boards",
        payload: { "Deliverable Description": "A snapshot of direction." },
      },
    },
    milestones: {
      "continuous-discovery": {
        slug: "continuous-discovery",
        name: "Continuous Discovery",
        payload: { "Milestone Description": "Stay close to users." },
      },
    },
  };
}

describe("buildFrameworkOverview", () => {
  it("builds all five sections for a linked role, with descriptions (AC5)", async () => {
    const repo = new FakeOverviewRepository({
      jobFunctions: JOB_FUNCTIONS,
      payloads: { "product-manager": pmPayload() },
      rows: pmRows(),
    });
    const result = await buildFrameworkOverview(repo, {
      title: "Product Manager",
      sourceOccupationCode: "product-manager",
    });
    expect(result.kind).toBe("linked");
    if (result.kind !== "linked") return;
    expect(result.jobFunction).toEqual({
      name: "Product Manager",
      code: "product-manager",
    });
    expect(result.sections.duties).toEqual([
      { name: "Product Management", description: "Own the product." },
    ]);
    expect(result.sections.deliverables).toEqual([
      { name: "Vision Boards", description: "A snapshot of direction." },
    ]);
    // Skills carry no description field.
    expect(result.sections.skills).toEqual([
      { name: "Prioritization", description: null },
    ]);
    expect(result.sections.milestones[0].name).toBe("Continuous Discovery");
    expect(result.sections.activities[0].name).toBe("Strategy Definition");
  });

  it("returns a suggestion (no sections) for a near-miss, without touching payloads", async () => {
    const repo = new FakeOverviewRepository({
      jobFunctions: JOB_FUNCTIONS,
      payloads: {},
      rows: {},
    });
    const result = await buildFrameworkOverview(repo, {
      title: "Sr. Product Manager",
      sourceOccupationCode: null,
    });
    expect(result).toEqual({
      kind: "suggested",
      jobFunction: { name: "Product Manager", code: "product-manager" },
    });
    expect(repo.hydrateCalls).toBe(0);
  });

  it("returns none when the role matches no job-function", async () => {
    const repo = new FakeOverviewRepository({
      jobFunctions: JOB_FUNCTIONS,
      payloads: {},
      rows: {},
    });
    const result = await buildFrameworkOverview(repo, {
      title: "Marine Biologist",
      sourceOccupationCode: null,
    });
    expect(result).toEqual({ kind: "none" });
  });

  it("degrades to none when a linked job-function has no payload (AC8 defensive)", async () => {
    const repo = new FakeOverviewRepository({
      jobFunctions: JOB_FUNCTIONS,
      payloads: { "product-manager": undefined },
      rows: {},
    });
    const result = await buildFrameworkOverview(repo, {
      title: "Product Manager",
      sourceOccupationCode: "product-manager",
    });
    expect(result).toEqual({ kind: "none" });
  });
});

describe("confirmJobFunction", () => {
  it("persists the link when the code names a real job-function, idempotently (HITL accept)", async () => {
    const repo = new FakeOverviewRepository({
      jobFunctions: JOB_FUNCTIONS,
      payloads: { "product-manager": {} },
      rows: {},
    });
    expect(await confirmJobFunction(repo, "role-1", "product-manager")).toBe(
      true
    );
    expect(await confirmJobFunction(repo, "role-1", "product-manager")).toBe(
      true
    );
    expect(repo.persisted.get("role-1")).toBe("product-manager");
    expect(repo.persisted.size).toBe(1);
  });

  it("does not persist an unrecognised code and reports failure (F1 hardening)", async () => {
    const repo = new FakeOverviewRepository({
      jobFunctions: JOB_FUNCTIONS,
      payloads: {},
      rows: {},
    });
    expect(await confirmJobFunction(repo, "role-1", "not-a-real-slug")).toBe(
      false
    );
    expect(repo.persisted.size).toBe(0);
  });
});
