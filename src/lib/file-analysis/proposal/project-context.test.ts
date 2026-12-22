import { describe, it, expect, vi } from "vitest";
import {
  buildProjectContext,
  resolveProjectContext,
  PROJECT_CONTEXT_CAPS,
} from "./project-context";
import type { ProjectHub } from "@/lib/projects/hub";

/** A ProjectHub with empty sections; override only what a test needs. */
function makeHub(overrides: Partial<ProjectHub> = {}): ProjectHub {
  return {
    project: {
      id: "proj-1",
      name: "Peer Pods",
      role: null,
      organisation: null,
      summary: null,
      status: "active",
      dateRangeLabel: "",
      createdAt: "2026-12-01T00:00:00.000Z",
    },
    status: "in_progress",
    health: {} as ProjectHub["health"],
    sourceCount: 0,
    skills: [],
    files: [],
    decisions: [],
    outcomes: [],
    moments: [],
    claims: [],
    openQuestions: [],
    ...overrides,
  };
}

const CURRENT = "file-current";

describe("buildProjectContext", () => {
  it("returns null for an empty project (no records, no other files, no moments)", () => {
    expect(buildProjectContext(makeHub(), CURRENT)).toBeNull();
  });

  it("includes project identity only when there is a body to anchor it", () => {
    const hub = makeHub({
      project: {
        ...makeHub().project,
        organisation: "Acme",
        role: "Facilitator",
        dateRangeLabel: "2025–2026",
        summary: "Peer learning pods.",
      },
      files: [{ id: "other", name: "notes.pdf", caption: null }],
    });
    const ctx = buildProjectContext(hub, CURRENT)!;
    expect(ctx).toContain("Project: Peer Pods");
    expect(ctx).toContain("Organisation: Acme");
    expect(ctx).toContain("Role: Facilitator");
    expect(ctx).toContain("Span: 2025–2026");
    expect(ctx).toContain("Summary: Peer learning pods.");
  });

  it("omits identity fields that are blank", () => {
    const hub = makeHub({
      moments: [{ id: "m1", kind: "insight" }],
    });
    const ctx = buildProjectContext(hub, CURRENT)!;
    expect(ctx).toContain("Project: Peer Pods");
    expect(ctx).not.toContain("Organisation:");
    expect(ctx).not.toContain("Role:");
    expect(ctx).not.toContain("Span:");
  });

  it("merges a record's decision and outcome into one line", () => {
    const hub = makeHub({
      decisions: [{ id: "r1", title: "Pilot", decision: "Ran a 6-week pilot" }],
      outcomes: [{ id: "r1", title: "Pilot", outcome: "80% retention" }],
    });
    const ctx = buildProjectContext(hub, CURRENT)!;
    expect(ctx).toContain("- Pilot: Ran a 6-week pilot → 80% retention");
  });

  it("lists a record that has a decision but no recorded outcome", () => {
    const hub = makeHub({
      decisions: [{ id: "r1", title: "Pilot", decision: "Ran a pilot" }],
    });
    const ctx = buildProjectContext(hub, CURRENT)!;
    expect(ctx).toContain("- Pilot: Ran a pilot");
    expect(ctx).not.toContain("→");
  });

  it("excludes the current file from the other-files list and shows captions", () => {
    const hub = makeHub({
      files: [
        { id: CURRENT, name: "this.pdf", caption: "the file being proposed" },
        { id: "o1", name: "deck.pdf", caption: "launch deck" },
        { id: "o2", name: "raw.pdf", caption: null },
      ],
    });
    const ctx = buildProjectContext(hub, CURRENT)!;
    expect(ctx).not.toContain("this.pdf");
    expect(ctx).toContain("- deck.pdf (launch deck)");
    expect(ctx).toContain("- raw.pdf");
  });

  it("caps records and files deterministically (newest-first order preserved)", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      id: `r${i}`,
      title: `Record ${i}`,
      decision: `decision ${i}`,
    }));
    const manyFiles = Array.from({ length: 12 }, (_, i) => ({
      id: `f${i}`,
      name: `file${i}.pdf`,
      caption: null,
    }));
    const hub = makeHub({ decisions: many, files: manyFiles });

    const ctx = buildProjectContext(hub, CURRENT)!;
    expect(ctx).toContain("Record 0");
    expect(ctx).toContain(`Record ${PROJECT_CONTEXT_CAPS.records - 1}`);
    expect(ctx).not.toContain(`Record ${PROJECT_CONTEXT_CAPS.records}`);
    expect(ctx).toContain("file0.pdf");
    expect(ctx).toContain(`file${PROJECT_CONTEXT_CAPS.files - 1}.pdf`);
    expect(ctx).not.toContain(`file${PROJECT_CONTEXT_CAPS.files}.pdf`);
  });

  it("respects custom caps", () => {
    const hub = makeHub({
      decisions: [
        { id: "r1", title: "A", decision: "a" },
        { id: "r2", title: "B", decision: "b" },
        { id: "r3", title: "C", decision: "c" },
      ],
    });
    const ctx = buildProjectContext(hub, CURRENT, { records: 2, files: 8 })!;
    expect(ctx).toContain("- A: a");
    expect(ctx).toContain("- B: b");
    expect(ctx).not.toContain("- C: c");
  });

  it("lists learning-moment kinds when present", () => {
    const hub = makeHub({
      moments: [
        { id: "m1", kind: "insight" },
        { id: "m2", kind: "mistake" },
      ],
    });
    const ctx = buildProjectContext(hub, CURRENT)!;
    expect(ctx).toContain("Learning moments captured: insight, mistake");
  });
});

describe("resolveProjectContext (resilience, AC5)", () => {
  it("builds context when the loader returns a populated hub", async () => {
    const hub = makeHub({
      decisions: [{ id: "r1", title: "Pilot", decision: "Ran a pilot" }],
    });
    const ctx = await resolveProjectContext(CURRENT, async () => hub);
    expect(ctx).toContain("- Pilot: Ran a pilot");
  });

  it("returns null when the loader yields no project/hub", async () => {
    const ctx = await resolveProjectContext(CURRENT, async () => null);
    expect(ctx).toBeNull();
  });

  it("returns null (never throws) when the loader errors — proposes on the file alone", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const ctx = await resolveProjectContext(CURRENT, async () => {
      throw new Error("db unreachable");
    });
    expect(ctx).toBeNull();
    errSpy.mockRestore();
  });

  it("returns null for a loaded-but-empty project (no regression)", async () => {
    const ctx = await resolveProjectContext(CURRENT, async () => makeHub());
    expect(ctx).toBeNull();
  });
});
