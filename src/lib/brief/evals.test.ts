import { describe, it, expect } from "vitest";
import { appendFileEntry, regenerateBrief, type BriefStore } from "./store";
import { groundEntry } from "./validate";
import { contentHash } from "./assemble";
import type { BriefEntryContent, BriefEntryRecord, BriefRecord } from "./types";

/**
 * Deterministic golden-set eval for the persisted project brief (card 37.6, ADR-0039; ai-evals
 * Phase-0 gate). These are the OFFLINE, mock-only checks that run in CI — they encode the three
 * properties the brief must hold across a GROWING multi-file project, with no paid model call:
 *
 *   (a) NO EARLIER FACT DISAPPEARS from the brief as files are added (the headline no-detail-loss
 *       requirement — the fact set is monotonically growing).
 *   (b) QUESTION COUNT DROPS once the brief supplies context (it suppresses already-answered
 *       dimensions), modelled deterministically by a context-aware asker.
 *   (c) NO GROUNDING REGRESSION — uncited notes never reach the brief (the grounding gate holds).
 *
 * The live-model eval (does the real model actually ask fewer, still-grounded questions?) is
 * deferred per the Phase-0 gate; this is its deterministic stand-in, mirroring how the other agent
 * golden-set cases are `covered_by_offline`.
 */

// ── A minimal in-memory store (the harness) ──────────────────────────────────────────────────────
function createStore() {
  const rows: BriefEntryRecord[] = [];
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
    async supersedeOtherFileEntries() {
      return 0;
    },
    async tombstoneFileEntries() {
      return 0;
    },
    async getBrief(projectId) {
      return briefs.get(projectId) ?? null;
    },
    async upsertBrief(input) {
      briefs.set(input.projectId, {
        summary: input.summary,
        fingerprint: input.fingerprint,
        version: (briefs.get(input.projectId)?.version ?? 0) + 1,
      });
    },
  };
  return { store, briefs };
}

const PROJ = "proj";
const USER = "user";

async function analyse(
  store: BriefStore,
  fileId: string,
  content: BriefEntryContent
): Promise<string> {
  // The real build pipeline: ground the model entry, append it, regenerate the summary.
  const grounded = groundEntry(content);
  await appendFileEntry(store, {
    userId: USER,
    projectId: PROJ,
    sourceFileId: fileId,
    content: grounded,
    contentHash: contentHash(grounded),
  });
  return regenerateBrief(store, { userId: USER, projectId: PROJ });
}

function fact(text: string, source = "p1") {
  return { text, source };
}

// A growing project: three files, each contributing distinct, citable facts.
const GOLDEN_FILES: { id: string; content: BriefEntryContent }[] = [
  {
    id: "file-1",
    content: {
      facts: [fact("Project: billing platform migration")],
      decisions: [fact("Chose a phased cutover")],
      people: [],
      timeframe: fact("2024 H1"),
      openQuestions: [],
    },
  },
  {
    id: "file-2",
    content: {
      facts: [fact("Served 40,000 customers")],
      decisions: [],
      people: [fact("Dana led as product manager")],
      timeframe: null,
      openQuestions: [],
    },
  },
  {
    id: "file-3",
    content: {
      facts: [fact("Cut invoice errors by 30%")],
      decisions: [fact("Adopted Stripe for payments")],
      people: [],
      timeframe: null,
      openQuestions: [fact("Phase 2 scope still open")],
    },
  },
];

const ALL_FACTS = [
  "Project: billing platform migration",
  "Chose a phased cutover",
  "2024 H1",
  "Served 40,000 customers",
  "Dana led as product manager",
  "Cut invoice errors by 30%",
  "Adopted Stripe for payments",
  "Phase 2 scope still open",
];

describe("golden-set (a): no earlier fact disappears as files are added", () => {
  it("every summary is a superset of the previous one, and the final holds every fact", async () => {
    const { store } = createStore();
    const summaries: string[] = [];
    for (const f of GOLDEN_FILES) {
      summaries.push(await analyse(store, f.id, f.content));
    }

    // Each fact, once introduced, is present in that summary and every later one (monotonic).
    const factFirstSeen: Record<string, number> = {
      "Project: billing platform migration": 0,
      "Chose a phased cutover": 0,
      "2024 H1": 0,
      "Served 40,000 customers": 1,
      "Dana led as product manager": 1,
      "Cut invoice errors by 30%": 2,
      "Adopted Stripe for payments": 2,
      "Phase 2 scope still open": 2,
    };
    for (const [factText, firstIdx] of Object.entries(factFirstSeen)) {
      for (let i = firstIdx; i < summaries.length; i++) {
        expect(summaries[i]).toContain(factText);
      }
    }

    // The final brief holds EVERY fact from EVERY file — nothing was lost.
    for (const f of ALL_FACTS) {
      expect(summaries[summaries.length - 1]).toContain(f);
    }
  });

  it("re-analysing an earlier file never drops a later file's facts", async () => {
    const { store } = createStore();
    for (const f of GOLDEN_FILES) await analyse(store, f.id, f.content);

    // File 1 is re-analysed with revised content (supersede), adding a note.
    const revised = await analyse(store, "file-1", {
      facts: [fact("Project: billing platform migration (v2)")],
      decisions: [fact("Chose a phased cutover")],
      people: [],
      timeframe: fact("2024 H1–H2"),
      openQuestions: [],
    });

    // Every OTHER file's fact is still present.
    expect(revised).toContain("Served 40,000 customers");
    expect(revised).toContain("Dana led as product manager");
    expect(revised).toContain("Cut invoice errors by 30%");
    expect(revised).toContain("Adopted Stripe for payments");
    expect(revised).toContain("Phase 2 scope still open");
  });
});

describe("golden-set (b): question count drops once the brief supplies context", () => {
  // A deterministic stand-in for the context-aware asker: ask one question per project dimension
  // the supplied context does NOT already answer. The brief answers more dimensions → fewer asks.
  const DIMENSIONS: { key: string; marker: RegExp }[] = [
    { key: "identity", marker: /project:/i },
    { key: "timeframe", marker: /2024/i },
    { key: "people", marker: /dana|manager/i },
    { key: "outcome", marker: /40,000|errors|%/i },
    { key: "decision", marker: /stripe|cutover/i },
  ];
  const questionsFor = (context: string): string[] =>
    DIMENSIONS.filter((d) => !d.marker.test(context)).map((d) => d.key);

  it("asks fewer questions with the brief than with no context", async () => {
    const { store } = createStore();
    for (const f of GOLDEN_FILES) await analyse(store, f.id, f.content);
    const brief = await regenerateBrief(store, {
      userId: USER,
      projectId: PROJ,
    });

    const withoutBrief = questionsFor("");
    const withBrief = questionsFor(brief);

    expect(withBrief.length).toBeLessThan(withoutBrief.length);
    // The brief answers every dimension here, so no re-asked question remains.
    expect(withBrief).toHaveLength(0);
  });
});

describe("golden-set (c): no grounding regression", () => {
  it("an uncited note never reaches the brief", async () => {
    const { store } = createStore();
    const summary = await analyse(store, "file-x", {
      facts: [
        fact("Grounded, cited fact", "p.3"),
        { text: "Ungrounded invented fact", source: "" }, // no citation → must be dropped
      ],
      decisions: [],
      people: [],
      timeframe: null,
      openQuestions: [],
    });
    expect(summary).toContain("Grounded, cited fact");
    expect(summary).not.toContain("Ungrounded invented fact");
  });
});
