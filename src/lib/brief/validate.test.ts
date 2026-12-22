import { describe, it, expect } from "vitest";
import { groundEntry, isEntryEmpty } from "./validate";
import { briefEntryContentSchema, type BriefEntryContent } from "./types";

/**
 * Grounding tests for a brief entry (card 37.2, ADR-0039). The checkpoint between the stochastic
 * model and the ledger: an uncited note is dropped, mirroring `groundProposal`.
 */

describe("briefEntryContentSchema", () => {
  it("applies empty-list defaults for omitted fields", () => {
    const parsed = briefEntryContentSchema.parse({});
    expect(parsed).toEqual({
      facts: [],
      decisions: [],
      people: [],
      openQuestions: [],
    });
  });
});

describe("groundEntry", () => {
  it("drops notes with an empty or whitespace source, keeps cited ones and trims them", () => {
    const raw: BriefEntryContent = {
      facts: [
        { text: "  Migrated billing  ", source: "  p.1  " },
        { text: "Uncited fact", source: "" },
        { text: "Whitespace source", source: "   " },
        { text: "   ", source: "p.2" }, // empty text dropped too
      ],
      decisions: [{ text: "Chose Stripe", source: "p.3" }],
      people: [],
      timeframe: { text: "2024", source: "" }, // uncited timeframe → null
      openQuestions: [{ text: "Scope of phase 2?", source: "p.4" }],
    };
    const grounded = groundEntry(raw);
    expect(grounded.facts).toEqual([
      { text: "Migrated billing", source: "p.1" },
    ]);
    expect(grounded.decisions).toEqual([
      { text: "Chose Stripe", source: "p.3" },
    ]);
    expect(grounded.timeframe).toBeNull();
    expect(grounded.openQuestions).toEqual([
      { text: "Scope of phase 2?", source: "p.4" },
    ]);
  });

  it("keeps a cited timeframe (trimmed)", () => {
    const grounded = groundEntry({
      facts: [],
      decisions: [],
      people: [],
      timeframe: { text: " Q1 2024 ", source: " p.1 " },
      openQuestions: [],
    });
    expect(grounded.timeframe).toEqual({ text: "Q1 2024", source: "p.1" });
  });

  it("handles a null/undefined timeframe", () => {
    const grounded = groundEntry({
      facts: [],
      decisions: [],
      people: [],
      timeframe: null,
      openQuestions: [],
    });
    expect(grounded.timeframe).toBeNull();
  });
});

describe("isEntryEmpty", () => {
  it("is true when nothing is grounded", () => {
    expect(
      isEntryEmpty({
        facts: [],
        decisions: [],
        people: [],
        timeframe: null,
        openQuestions: [],
      })
    ).toBe(true);
  });

  it("is false when any field has a grounded note", () => {
    expect(
      isEntryEmpty({
        facts: [],
        decisions: [],
        people: [],
        timeframe: { text: "2024", source: "p.1" },
        openQuestions: [],
      })
    ).toBe(false);
  });
});
