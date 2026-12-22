import { describe, it, expect, vi } from "vitest";
import { buildBrief, type BriefBuilderDeps } from "./builder";
import { appendFileEntry, regenerateBrief, type BriefStore } from "./store";
import { assembleSummary, contentHash } from "./assemble";
import type { BriefEntryContent, BriefEntryRecord, BriefRecord } from "./types";

/**
 * Brief Builder orchestrator tests (card 37.2, ADR-0039). Drives the FSM with injected fakes (no
 * network/DB). Covers the happy path, the empty-entry path, each failure step, and the headline
 * invariants at the loop level (I1 one-file append; I4 rebuildability from the same files).
 */

type StoreRow = BriefEntryRecord;

function createFakeStore(opts?: { failOn?: "insert" | "summary" }) {
  const rows: StoreRow[] = [];
  const briefs = new Map<string, BriefRecord>();
  let seq = 0;

  const store: BriefStore = {
    async listLiveEntries(projectId) {
      return rows
        .filter((r) => r.projectId === projectId && r.supersededAt === null)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((r) => ({ ...r }));
    },
    async insertEntryIfNew(input) {
      if (opts?.failOn === "insert") throw new Error("insert boom");
      const existing = rows.find(
        (r) =>
          r.projectId === input.projectId &&
          r.sourceFileId === input.sourceFileId &&
          r.contentHash === input.contentHash
      );
      if (existing) return { id: existing.id, inserted: false };
      const id = `row-${++seq}`;
      rows.push({
        id,
        projectId: input.projectId,
        sourceFileId: input.sourceFileId,
        content: input.content,
        contentHash: input.contentHash,
        supersededAt: null,
        createdAt: `t${String(seq).padStart(3, "0")}`,
      });
      return { id, inserted: true };
    },
    async supersedeOtherFileEntries(projectId, sourceFileId, keepId) {
      let n = 0;
      for (const r of rows) {
        if (
          r.projectId === projectId &&
          r.sourceFileId === sourceFileId &&
          r.id !== keepId &&
          r.supersededAt === null
        ) {
          r.supersededAt = "x";
          n++;
        }
      }
      return n;
    },
    async tombstoneFileEntries() {
      return 0;
    },
    async getBrief(projectId) {
      return briefs.get(projectId) ?? null;
    },
    async upsertBrief(input) {
      if (opts?.failOn === "summary") throw new Error("summary boom");
      briefs.set(input.projectId, {
        summary: input.summary,
        fingerprint: input.fingerprint,
        version: (briefs.get(input.projectId)?.version ?? 0) + 1,
      });
    },
  };
  return { store, rows, briefs };
}

const PROJ = "proj";
const USER = "user";

function factEntry(fact: string): BriefEntryContent {
  return {
    facts: [{ text: fact, source: "p1" }],
    decisions: [],
    people: [],
    timeframe: null,
    openQuestions: [],
  };
}

const EMPTY_ENTRY: BriefEntryContent = {
  // Every note uncited → grounding drops them all → entry_empty path.
  facts: [{ text: "uncited", source: "" }],
  decisions: [],
  people: [],
  timeframe: null,
  openQuestions: [],
};

function deps(
  store: BriefStore,
  extractEntry: BriefBuilderDeps["extractEntry"]
): BriefBuilderDeps {
  return { store, extractEntry };
}

describe("buildBrief — happy path", () => {
  it("extracts, appends one row, refreshes the summary, completes", async () => {
    const { store, rows, briefs } = createFakeStore();
    const extract = vi.fn().mockResolvedValue(factEntry("Migrated billing"));

    const result = await buildBrief(deps(store, extract), {
      userId: USER,
      projectId: PROJ,
      sourceFileId: "file-a",
      fileText: "some text",
    });

    expect(result.state.status).toBe("complete");
    expect(result.appended).toBe(true);
    expect(rows).toHaveLength(1);
    expect(briefs.get(PROJ)!.summary).toContain("Migrated billing");
  });
});

describe("buildBrief — empty entry", () => {
  it("appends nothing but still refreshes the summary", async () => {
    const { store, rows, briefs } = createFakeStore();
    const extract = vi.fn().mockResolvedValue(EMPTY_ENTRY);

    const result = await buildBrief(deps(store, extract), {
      userId: USER,
      projectId: PROJ,
      sourceFileId: "file-a",
      fileText: "thin file",
    });

    expect(result.state.status).toBe("complete");
    expect(result.appended).toBe(false);
    expect(rows).toHaveLength(0);
    // The summary view is still (re)written — here empty, since there are no live entries.
    expect(briefs.get(PROJ)).toBeDefined();
  });
});

describe("buildBrief — failures leave the ledger intact", () => {
  it("extract failure → failed(extract), nothing written", async () => {
    const { store, rows, briefs } = createFakeStore();
    const extract = vi.fn().mockRejectedValue(new Error("model down"));
    const result = await buildBrief(deps(store, extract), {
      userId: USER,
      projectId: PROJ,
      sourceFileId: "file-a",
      fileText: "x",
    });
    expect(result.state).toMatchObject({ status: "failed", step: "extract" });
    expect(rows).toHaveLength(0);
    expect(briefs.size).toBe(0);
  });

  it("append failure → failed(append)", async () => {
    const { store } = createFakeStore({ failOn: "insert" });
    const extract = vi.fn().mockResolvedValue(factEntry("A"));
    const result = await buildBrief(deps(store, extract), {
      userId: USER,
      projectId: PROJ,
      sourceFileId: "file-a",
      fileText: "x",
    });
    expect(result.state).toMatchObject({ status: "failed", step: "append" });
    expect(result.appended).toBe(false);
  });

  it("summary failure → failed(summary), the appended row survives", async () => {
    const { store, rows } = createFakeStore({ failOn: "summary" });
    const extract = vi.fn().mockResolvedValue(factEntry("A"));
    const result = await buildBrief(deps(store, extract), {
      userId: USER,
      projectId: PROJ,
      sourceFileId: "file-a",
      fileText: "x",
    });
    expect(result.state).toMatchObject({ status: "failed", step: "summary" });
    expect(rows).toHaveLength(1); // ledger kept its detail; only the view is stale
  });
});

describe("buildBrief — I1 across a growing project", () => {
  it("analysing file N appends one row and never alters files 1..N-1", async () => {
    const { store, rows } = createFakeStore();
    const byText: Record<string, BriefEntryContent> = {
      "text-a": factEntry("fact A"),
      "text-b": factEntry("fact B"),
      "text-c": factEntry("fact C"),
    };
    const extract = vi.fn((t: string) => Promise.resolve(byText[t]));

    for (const [i, [text, file]] of [
      ["text-a", "file-a"],
      ["text-b", "file-b"],
      ["text-c", "file-c"],
    ].entries()) {
      await buildBrief(deps(store, extract), {
        userId: USER,
        projectId: PROJ,
        sourceFileId: file,
        fileText: text,
      });
      // After each analyse there are exactly i+1 live rows and all earlier facts persist.
      const live = rows.filter((r) => r.supersededAt === null);
      expect(live).toHaveLength(i + 1);
    }
    const summary = assembleSummary(await store.listLiveEntries(PROJ));
    expect(summary).toContain("fact A");
    expect(summary).toContain("fact B");
    expect(summary).toContain("fact C");
  });
});

describe("I4 — the ledger is rebuildable from the same files", () => {
  it("rebuilding a fresh ledger from the same files yields the same summary", async () => {
    const files: { id: string; text: string; content: BriefEntryContent }[] = [
      { id: "file-a", text: "ta", content: factEntry("fact A") },
      { id: "file-b", text: "tb", content: factEntry("fact B") },
      { id: "file-c", text: "tc", content: factEntry("fact C") },
    ];

    // Rebuild directly from source (files) into a fresh store, as a worst-case recovery would.
    const { store } = createFakeStore();
    for (const f of files) {
      await appendFileEntry(store, {
        userId: USER,
        projectId: PROJ,
        sourceFileId: f.id,
        content: f.content,
        contentHash: contentHash(f.content),
      });
    }
    const rebuilt = await regenerateBrief(store, {
      userId: USER,
      projectId: PROJ,
    });

    const expected = assembleSummary(await store.listLiveEntries(PROJ));
    expect(rebuilt).toBe(expected);
    expect(rebuilt).toContain("fact A");
    expect(rebuilt).toContain("fact B");
    expect(rebuilt).toContain("fact C");
  });
});
