import { describe, it, expect } from "vitest";
import {
  buildContext,
  isRelevant,
  formatHit,
  prioritizeKeywordMatches,
} from "./context";
import { NOT_FOUND } from "./config";
import type { Hit } from "./types";

function hit(over: Partial<Hit> = {}): Hit {
  return {
    id: "onet:15-2051.00:tasks",
    source: "onet",
    ref_id: "15-2051.00",
    title: "Data Scientists",
    section: "tasks",
    content: "Analyze data to build predictive models.",
    keyword_rank: null,
    semantic_rank: 1,
    similarity: 0.5,
    score: 0.02,
    ...over,
  };
}

describe("isRelevant", () => {
  it("keeps a keyword-only hit even with low/null similarity", () => {
    expect(isRelevant(hit({ keyword_rank: 1, similarity: null }), 0.3)).toBe(
      true
    );
  });
  it("keeps a vector hit at or above the threshold", () => {
    expect(isRelevant(hit({ keyword_rank: null, similarity: 0.3 }), 0.3)).toBe(
      true
    );
  });
  it("drops a vector-only hit below the threshold", () => {
    expect(isRelevant(hit({ keyword_rank: null, similarity: 0.29 }), 0.3)).toBe(
      false
    );
  });
});

describe("formatHit", () => {
  it("renders [source · id · section] content", () => {
    expect(formatHit(hit())).toBe(
      "[onet · 15-2051.00 · tasks] Analyze data to build predictive models."
    );
  });
  it("omits the 'entity' pseudo-section", () => {
    expect(
      formatHit(
        hit({
          source: "techfleet-spf",
          ref_id: "sql",
          section: "entity",
          content: "SQL",
        })
      )
    ).toBe("[techfleet-spf · sql] SQL");
  });
});

describe("buildContext", () => {
  it("returns the reference sentinel when nothing is relevant", () => {
    const out = buildContext([hit({ keyword_rank: null, similarity: 0.1 })], {
      corpus: "reference",
    });
    expect(out.found).toBe(false);
    expect(out.context).toBe(NOT_FOUND.reference);
    expect(out.sources).toEqual([]);
    expect(out.hits).toHaveLength(1); // raw hits preserved for debugging
  });

  it("returns the evidence sentinel for the evidence corpus", () => {
    const out = buildContext([], { corpus: "evidence" });
    expect(out.found).toBe(false);
    expect(out.context).toBe(NOT_FOUND.evidence);
  });

  it("builds grounded context and deduped citations from relevant hits", () => {
    const out = buildContext(
      [
        hit({ ref_id: "15-2051.00", section: "tasks", similarity: 0.6 }),
        hit({
          id: "onet:15-2051.00:skills",
          ref_id: "15-2051.00", // same occupation, different section
          section: "skills",
          content: "Programming; Statistics.",
          similarity: 0.55,
        }),
        hit({
          id: "techfleet-spf:sql:entity",
          source: "techfleet-spf",
          ref_id: "sql",
          title: "SQL",
          section: "entity",
          content: "Structured Query Language.",
          keyword_rank: 1,
          similarity: null,
        }),
      ],
      { corpus: "reference" }
    );
    expect(out.found).toBe(true);
    expect(out.context).toContain("[onet · 15-2051.00 · tasks]");
    expect(out.context).toContain("[techfleet-spf · sql]");
    // Two occupation sections dedup to one citation; SQL is a second. The SQL hit matched a
    // keyword, so it leads the semantic-only occupation sections (prioritizeKeywordMatches).
    expect(out.sources).toEqual([
      { source: "techfleet-spf", id: "sql", title: "SQL" },
      { source: "onet", id: "15-2051.00", title: "Data Scientists" },
    ]);
  });

  it("drops irrelevant hits but keeps the relevant ones", () => {
    const out = buildContext(
      [
        hit({ ref_id: "A", keyword_rank: null, similarity: 0.1 }), // dropped
        hit({ ref_id: "B", keyword_rank: null, similarity: 0.9 }), // kept
      ],
      { corpus: "reference" }
    );
    expect(out.sources.map((s) => s.id)).toEqual(["B"]);
  });

  it("caps context at maxContextChars without splitting a block", () => {
    const big = "x".repeat(400);
    const out = buildContext(
      [
        hit({ ref_id: "A", content: big, similarity: 0.9 }),
        hit({ ref_id: "B", content: big, similarity: 0.9 }),
        hit({ ref_id: "C", content: big, similarity: 0.9 }),
      ],
      { corpus: "reference", maxContextChars: 500 }
    );
    // Only the first block fits under 500; blocks are whole.
    expect(out.context).toContain("· A · tasks]");
    expect(out.context).not.toContain("· B · tasks]");
    expect(out.context.length).toBeLessThanOrEqual(500);
  });

  it("always keeps at least the first relevant block even if it alone exceeds the cap", () => {
    const out = buildContext(
      [hit({ ref_id: "A", content: "y".repeat(50), similarity: 0.9 })],
      {
        corpus: "reference",
        maxContextChars: 10,
      }
    );
    expect(out.found).toBe(true);
    expect(out.context).toContain("· A · tasks]");
  });

  it("skips an oversize block but keeps a later block that still fits (recall)", () => {
    const big = "x".repeat(400);
    const out = buildContext(
      [
        hit({ ref_id: "A", content: "small", similarity: 0.9 }),
        hit({ ref_id: "B", content: big, similarity: 0.9 }), // overflows — skipped, not a stop
        hit({ ref_id: "C", content: "also small", similarity: 0.9 }),
      ],
      { corpus: "reference", maxContextChars: 60 }
    );
    // Before the fix a single oversize block stopped packing and dropped C entirely.
    expect(out.sources.map((s) => s.id)).toEqual(["A", "C"]);
  });
});

describe("prioritizeKeywordMatches", () => {
  it("moves keyword matches ahead of semantic-only hits, stably", () => {
    const k1 = hit({ ref_id: "k1", keyword_rank: 1 });
    const s1 = hit({ ref_id: "s1", keyword_rank: null, similarity: 0.9 });
    const k2 = hit({ ref_id: "k2", keyword_rank: 2 });
    const s2 = hit({ ref_id: "s2", keyword_rank: null, similarity: 0.8 });
    expect(
      prioritizeKeywordMatches([s1, k1, s2, k2]).map((h) => h.ref_id)
    ).toEqual(["k1", "k2", "s1", "s2"]);
  });

  it("leaves order unchanged when every hit is the same kind", () => {
    const a = hit({ ref_id: "a", keyword_rank: null, similarity: 0.9 });
    const b = hit({ ref_id: "b", keyword_rank: null, similarity: 0.8 });
    expect(prioritizeKeywordMatches([a, b]).map((h) => h.ref_id)).toEqual([
      "a",
      "b",
    ]);
  });
});

/**
 * Card F2 regression: a claim that plainly supports two requirements must be recalled for
 * BOTH within one run. Each requirement's query scores the same evidence pool a little
 * differently; without keyword-prioritised packing a semantic-only chunk can crowd the claim
 * out of the limited context for one requirement while it survives for a closely-related one.
 */
describe("consistent recall across requirements (card F2)", () => {
  // The user's own claim: cutting production incidents ~60%. It keyword-matches "incident".
  const incidentClaim = (over: Partial<Hit> = {}): Hit =>
    hit({
      id: "ev:incident-claim",
      source: "decision_record",
      ref_id: "Reduced incidents 60%",
      title: "Reduced incidents 60%",
      section: "",
      content: "Cut production incidents by roughly 60% over two quarters.",
      keyword_rank: 1,
      ...over,
    });

  // A large, semantic-only chunk that would exhaust the budget if packed first.
  const filler = (id: string): Hit =>
    hit({
      id: `ev:${id}`,
      source: "decision_record",
      ref_id: id,
      title: id,
      section: "",
      content: "y".repeat(400),
      keyword_rank: null,
      similarity: 0.6,
    });

  const BUDGET = 500;

  it("recalls the incident claim ranked first for requirement A", () => {
    const out = buildContext(
      [incidentClaim({ score: 0.05 }), filler("fillerA")],
      {
        corpus: "evidence",
        maxContextChars: BUDGET,
      }
    );
    expect(out.sources.map((s) => s.id)).toContain("Reduced incidents 60%");
  });

  it("still recalls the SAME claim when it ranks below filler for requirement B", () => {
    // Requirement B's query scores the filler above the claim; the RPC returns it first.
    const out = buildContext(
      [filler("fillerB"), incidentClaim({ score: 0.01 })],
      {
        corpus: "evidence",
        maxContextChars: BUDGET,
      }
    );
    // The keyword-matching claim is packed ahead of the semantic-only filler, so it survives
    // the budget here too — recalled for both requirements, not just the one where it ranked high.
    expect(out.sources.map((s) => s.id)).toContain("Reduced incidents 60%");
  });
});
