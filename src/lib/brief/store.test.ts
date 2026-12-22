import { describe, it, expect } from "vitest";
import {
  appendFileEntry,
  ensureFreshBrief,
  regenerateBrief,
  tombstoneAndRefresh,
  type AppendEntryInput,
  type BriefStore,
  type UpsertBriefInput,
} from "./store";
import { fingerprintEntries } from "./assemble";
import type { BriefEntryContent, BriefEntryRecord, BriefRecord } from "./types";

/**
 * Store-logic + no-detail-loss invariant tests (card 37.2/37.4, ADR-0039), proven against an
 * in-memory fake that mirrors the real Supabase semantics (idempotent upsert, file-scoped
 * supersede, tombstone, fingerprint staleness). These pin invariants I1–I3; I4 (rebuildability) is
 * pinned in builder.test.ts by rebuilding a fresh ledger from the same files.
 */

type StoreRow = BriefEntryRecord & { userId: string };

/** A full in-memory BriefStore. Also records calls so tests can assert scoping (I1). */
function createFakeStore() {
  const rows: StoreRow[] = [];
  const briefs = new Map<string, BriefRecord & { userId: string }>();
  let seq = 0;
  const supersedeCalls: { sourceFileId: string; keepId: string }[] = [];

  const store: BriefStore = {
    async listLiveEntries(projectId) {
      return rows
        .filter((r) => r.projectId === projectId && r.supersededAt === null)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((r) => ({ ...r }));
    },
    async insertEntryIfNew(input: AppendEntryInput) {
      // Unique key spans ALL rows (live or superseded), like the DB constraint.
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
        userId: input.userId,
        projectId: input.projectId,
        sourceFileId: input.sourceFileId,
        content: input.content,
        contentHash: input.contentHash,
        supersededAt: null,
        createdAt: `2024-01-01T00:00:${String(seq).padStart(2, "0")}`,
      });
      return { id, inserted: true };
    },
    async supersedeOtherFileEntries(projectId, sourceFileId, keepId) {
      supersedeCalls.push({ sourceFileId, keepId });
      let n = 0;
      for (const r of rows) {
        if (
          r.projectId === projectId &&
          r.sourceFileId === sourceFileId &&
          r.id !== keepId &&
          r.supersededAt === null
        ) {
          r.supersededAt = "2024-02-01";
          n++;
        }
      }
      return n;
    },
    async tombstoneFileEntries(projectId, sourceFileId) {
      let n = 0;
      for (const r of rows) {
        if (
          r.projectId === projectId &&
          r.sourceFileId === sourceFileId &&
          r.supersededAt === null
        ) {
          r.supersededAt = "2024-03-01";
          n++;
        }
      }
      return n;
    },
    async getBrief(projectId) {
      return briefs.get(projectId) ?? null;
    },
    async upsertBrief(input: UpsertBriefInput) {
      const cur = briefs.get(input.projectId);
      briefs.set(input.projectId, {
        userId: input.userId,
        summary: input.summary,
        fingerprint: input.fingerprint,
        version: (cur?.version ?? 0) + 1,
      });
    },
  };

  return { store, rows, briefs, supersedeCalls };
}

const PROJ = "proj-1";
const USER = "user-1";

function contentFor(fact: string): BriefEntryContent {
  return {
    facts: [{ text: fact, source: "p1" }],
    decisions: [],
    people: [],
    timeframe: null,
    openQuestions: [],
  };
}

async function append(
  store: BriefStore,
  fileId: string,
  fact: string,
  hash: string
) {
  return appendFileEntry(store, {
    userId: USER,
    projectId: PROJ,
    sourceFileId: fileId,
    content: contentFor(fact),
    contentHash: hash,
  });
}

describe("appendFileEntry — I1 (analysing file N touches only file N)", () => {
  it("appends exactly one row and supersedes only the same file's prior entries", async () => {
    const { store, rows, supersedeCalls } = createFakeStore();

    await append(store, "file-a", "fact A", "ha");
    await append(store, "file-b", "fact B", "hb");
    await append(store, "file-c", "fact C", "hc");

    // Three live rows, one per file; nothing superseded (every file is distinct).
    expect(rows.filter((r) => r.supersededAt === null)).toHaveLength(3);
    // Every supersede call was scoped to the file just appended — never another file.
    for (const call of supersedeCalls) {
      const appendedRow = rows.find((r) => r.id === call.keepId)!;
      expect(appendedRow.sourceFileId).toBe(call.sourceFileId);
    }

    // Appending file-c did not modify file-a's or file-b's rows.
    const a = rows.find((r) => r.sourceFileId === "file-a")!;
    const b = rows.find((r) => r.sourceFileId === "file-b")!;
    expect(a.supersededAt).toBeNull();
    expect(a.content.facts[0].text).toBe("fact A");
    expect(b.supersededAt).toBeNull();
  });
});

describe("appendFileEntry — I2 (supersede, never destroy) + idempotency", () => {
  it("re-analysing with new content supersedes the prior row but keeps it", async () => {
    const { store, rows } = createFakeStore();

    await append(store, "file-a", "v1", "h-v1");
    const second = await append(store, "file-a", "v2", "h-v2");

    expect(second.inserted).toBe(true);
    // Both rows still present — the v1 row is superseded, not deleted.
    expect(rows).toHaveLength(2);
    const v1 = rows.find((r) => r.contentHash === "h-v1")!;
    const v2 = rows.find((r) => r.contentHash === "h-v2")!;
    expect(v1.supersededAt).not.toBeNull();
    expect(v2.supersededAt).toBeNull();

    const live = await store.listLiveEntries(PROJ);
    expect(live).toHaveLength(1);
    expect(live[0].content.facts[0].text).toBe("v2");
  });

  it("re-analysing identical content appends nothing and supersedes nothing (idempotent)", async () => {
    const { store, rows } = createFakeStore();

    await append(store, "file-a", "same", "h-same");
    const again = await append(store, "file-a", "same", "h-same");

    expect(again.inserted).toBe(false);
    expect(rows).toHaveLength(1);
    expect(rows[0].supersededAt).toBeNull();
  });
});

describe("regenerateBrief — I3 (rebuildable view)", () => {
  it("regenerating twice without ledger change yields the same summary + fingerprint", async () => {
    const { store, briefs } = createFakeStore();
    await append(store, "file-a", "fact A", "ha");
    await append(store, "file-b", "fact B", "hb");

    const s1 = await regenerateBrief(store, { userId: USER, projectId: PROJ });
    const fp1 = briefs.get(PROJ)!.fingerprint;

    // Simulate deleting the summary view, then regenerate from the untouched ledger.
    briefs.delete(PROJ);
    const s2 = await regenerateBrief(store, { userId: USER, projectId: PROJ });
    const fp2 = briefs.get(PROJ)!.fingerprint;

    expect(s2).toBe(s1); // same facts
    expect(fp2).toBe(fp1);
    expect(s1).toContain("fact A");
    expect(s1).toContain("fact B");
  });

  it("bumps the version on each regeneration", async () => {
    const { store, briefs } = createFakeStore();
    await append(store, "file-a", "fact A", "ha");
    await regenerateBrief(store, { userId: USER, projectId: PROJ });
    await regenerateBrief(store, { userId: USER, projectId: PROJ });
    expect(briefs.get(PROJ)!.version).toBe(2);
  });
});

describe("tombstoneAndRefresh (37.4)", () => {
  it("drops only the deleted file's notes and keeps the rest", async () => {
    const { store, rows } = createFakeStore();
    await append(store, "file-a", "fact A", "ha");
    await append(store, "file-b", "fact B", "hb");

    const summary = await tombstoneAndRefresh(store, {
      userId: USER,
      projectId: PROJ,
      sourceFileId: "file-a",
    });

    expect(summary).not.toContain("fact A");
    expect(summary).toContain("fact B");
    // The tombstoned rows are kept (append-only), just superseded.
    expect(rows).toHaveLength(2);
    expect(
      rows.find((r) => r.sourceFileId === "file-a")!.supersededAt
    ).not.toBeNull();
  });
});

describe("ensureFreshBrief (37.4 freshness)", () => {
  it("returns null when the project has no live entries", async () => {
    const { store } = createFakeStore();
    expect(
      await ensureFreshBrief(store, { userId: USER, projectId: PROJ })
    ).toBeNull();
  });

  it("returns the stored summary when the fingerprint still matches", async () => {
    const { store } = createFakeStore();
    await append(store, "file-a", "fact A", "ha");
    const built = await regenerateBrief(store, {
      userId: USER,
      projectId: PROJ,
    });
    const fresh = await ensureFreshBrief(store, {
      userId: USER,
      projectId: PROJ,
    });
    expect(fresh).toBe(built);
  });

  it("regenerates when the stored fingerprint is stale", async () => {
    const { store, briefs } = createFakeStore();
    await append(store, "file-a", "fact A", "ha");
    await regenerateBrief(store, { userId: USER, projectId: PROJ });

    // A new file arrives but the brief was not refreshed → stored fingerprint is now stale.
    await append(store, "file-b", "fact B", "hb");
    const stored = briefs.get(PROJ)!;
    const live = await store.listLiveEntries(PROJ);
    expect(stored.fingerprint).not.toBe(
      fingerprintEntries(
        live.map((e) => ({ id: e.id, contentHash: e.contentHash }))
      )
    );

    const fresh = await ensureFreshBrief(store, {
      userId: USER,
      projectId: PROJ,
    });
    expect(fresh).toContain("fact A");
    expect(fresh).toContain("fact B"); // the new file is now reflected
  });
});
