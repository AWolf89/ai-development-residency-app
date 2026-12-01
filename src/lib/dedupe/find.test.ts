import { describe, it, expect } from "vitest";
import { findDuplicateClaims, type FindDuplicatesDeps } from "./find";
import type { DedupeDraft } from "./types";
import type { Hit, Retrieval } from "@/lib/rag/types";

const DRAFT: DedupeDraft = {
  title: "Idempotent payment capture",
  decision: "Added a dedupe table",
  outcome: "Stopped duplicate charges",
};

function hit(overrides: Partial<Hit>): Hit {
  return {
    id: "chunk-1",
    source: "decision_record",
    ref_id: "Payment capture",
    title: "Payment capture",
    section: "",
    content: "",
    keyword_rank: null,
    semantic_rank: 1,
    similarity: 0.9,
    score: 0.5,
    ...overrides,
  };
}

function retrieval(hits: Hit[]): Retrieval {
  return { found: hits.length > 0, context: "", sources: [], hits };
}

/** Build injected deps from a canned retrieval and a chunk→record map. */
function deps(
  hits: Hit[],
  records: Record<string, string>
): FindDuplicatesDeps {
  return {
    retrieveEvidence: async () => retrieval(hits),
    resolveChunkRecords: async (ids) =>
      new Map(ids.filter((id) => id in records).map((id) => [id, records[id]])),
  };
}

describe("findDuplicateClaims", () => {
  it("returns a candidate for a near-duplicate backed by a record", async () => {
    const out = await findDuplicateClaims(
      deps([hit({ id: "c1", title: "Payment capture", similarity: 0.88 })], {
        c1: "rec-1",
      }),
      { draft: DRAFT, excludeRecordId: null }
    );
    expect(out).toEqual([
      {
        recordId: "rec-1",
        title: "Payment capture",
        similarity: 0.88,
        score: 0.5,
      },
    ]);
  });

  it("returns [] for an empty draft without retrieving", async () => {
    let called = false;
    const out = await findDuplicateClaims(
      {
        retrieveEvidence: async () => {
          called = true;
          return retrieval([]);
        },
        resolveChunkRecords: async () => new Map(),
      },
      { draft: { title: "" }, excludeRecordId: null }
    );
    expect(out).toEqual([]);
    expect(called).toBe(false);
  });

  it("returns [] when nothing clears the matcher bar", async () => {
    const out = await findDuplicateClaims(
      deps([hit({ similarity: 0.2 })], { "chunk-1": "rec-1" }),
      { draft: DRAFT, excludeRecordId: null }
    );
    expect(out).toEqual([]);
  });

  it("drops a chunk that resolves to no record", async () => {
    const out = await findDuplicateClaims(
      deps([hit({ id: "c1" })], {}), // c1 not in the record map
      { draft: DRAFT, excludeRecordId: null }
    );
    expect(out).toEqual([]);
  });

  it("excludes the draft's own record on a resave", async () => {
    const out = await findDuplicateClaims(
      deps([hit({ id: "c1" })], { c1: "rec-self" }),
      { draft: DRAFT, excludeRecordId: "rec-self" }
    );
    expect(out).toEqual([]);
  });

  it("collapses several chunks of one record into a single best-scoring candidate", async () => {
    const out = await findDuplicateClaims(
      deps(
        [
          hit({ id: "c1", title: "Lower", score: 0.3 }),
          hit({ id: "c2", title: "Higher", score: 0.8 }),
        ],
        { c1: "rec-1", c2: "rec-1" }
      ),
      { draft: DRAFT, excludeRecordId: null }
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      recordId: "rec-1",
      title: "Higher",
      score: 0.8,
    });
  });

  it("ranks multiple records by score, descending", async () => {
    const out = await findDuplicateClaims(
      deps(
        [
          hit({ id: "a", score: 0.3 }),
          hit({ id: "b", score: 0.9 }),
          hit({ id: "c", score: 0.6 }),
        ],
        { a: "rec-a", b: "rec-b", c: "rec-c" }
      ),
      { draft: DRAFT, excludeRecordId: null }
    );
    expect(out.map((c) => c.recordId)).toEqual(["rec-b", "rec-c", "rec-a"]);
  });
});
