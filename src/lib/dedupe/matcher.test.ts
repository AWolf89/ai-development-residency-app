import { describe, it, expect } from "vitest";
import { candidateQuery, pickNearDuplicates } from "./matcher";
import {
  MAX_DUPLICATE_CANDIDATES,
  NEAR_DUPLICATE_SIMILARITY,
  type DedupeDraft,
} from "./types";
import type { Hit } from "@/lib/rag/types";

/** Build an evidence Hit with sane defaults; override only what a case cares about. */
function hit(overrides: Partial<Hit>): Hit {
  return {
    id: "chunk-1",
    source: "decision_record",
    ref_id: "A claim",
    title: "A claim",
    section: "",
    content: "",
    keyword_rank: null,
    semantic_rank: 1,
    similarity: 0.9,
    score: 0.5,
    ...overrides,
  };
}

describe("candidateQuery", () => {
  it("joins title, decision and outcome", () => {
    const draft: DedupeDraft = {
      title: "Idempotent payment capture",
      decision: "Added a dedupe table",
      outcome: "Stopped duplicate charges",
    };
    expect(candidateQuery(draft)).toBe(
      "Idempotent payment capture\nAdded a dedupe table\nStopped duplicate charges"
    );
  });

  it("drops blank and absent fields and trims", () => {
    const draft: DedupeDraft = {
      title: "  Led the migration  ",
      decision: "",
      outcome: null,
    };
    expect(candidateQuery(draft)).toBe("Led the migration");
  });
});

describe("pickNearDuplicates", () => {
  it("keeps record-backed hits at or above the threshold", () => {
    const out = pickNearDuplicates([
      hit({ id: "c1", title: "Payment capture", similarity: 0.82 }),
    ]);
    expect(out).toEqual([
      { chunkId: "c1", title: "Payment capture", similarity: 0.82, score: 0.5 },
    ]);
  });

  it("drops hits below the threshold", () => {
    const out = pickNearDuplicates([
      hit({ similarity: NEAR_DUPLICATE_SIMILARITY - 0.01 }),
    ]);
    expect(out).toEqual([]);
  });

  it("keeps a hit exactly at the threshold", () => {
    const out = pickNearDuplicates([
      hit({ id: "edge", similarity: NEAR_DUPLICATE_SIMILARITY }),
    ]);
    expect(out).toHaveLength(1);
  });

  it("drops file-backed hits even when similar (only saved claims can be duplicated)", () => {
    const out = pickNearDuplicates([
      hit({ source: "file", similarity: 0.99 }),
    ]);
    expect(out).toEqual([]);
  });

  it("drops keyword-only hits with no cosine similarity", () => {
    const out = pickNearDuplicates([
      hit({ similarity: null, keyword_rank: 1 }),
    ]);
    expect(out).toEqual([]);
  });

  it("ranks by fused score, descending", () => {
    const out = pickNearDuplicates([
      hit({ id: "low", score: 0.2 }),
      hit({ id: "high", score: 0.9 }),
      hit({ id: "mid", score: 0.5 }),
    ]);
    expect(out.map((c) => c.chunkId)).toEqual(["high", "mid", "low"]);
  });

  it("caps to the top N candidates", () => {
    const many = Array.from({ length: MAX_DUPLICATE_CANDIDATES + 2 }, (_, i) =>
      hit({ id: `c${i}`, score: i / 10 })
    );
    expect(pickNearDuplicates(many)).toHaveLength(MAX_DUPLICATE_CANDIDATES);
  });

  it("honours custom threshold and max", () => {
    const out = pickNearDuplicates(
      [
        hit({ id: "a", similarity: 0.5, score: 0.3 }),
        hit({ id: "b", similarity: 0.95, score: 0.9 }),
      ],
      { threshold: 0.45, max: 1 }
    );
    expect(out.map((c) => c.chunkId)).toEqual(["b"]);
  });
});
