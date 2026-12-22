import { describe, it, expect } from "vitest";
import { createBriefBuilder, isTerminal, reduce } from "./machine";
import type { BriefBuilderState, BriefEntryContent } from "./types";

/**
 * Pure reducer tests for the Brief Builder FSM (card 37.2, ADR-0039). No IO: every transition is
 * exercised with canned (state, event) pairs. 100% of the router is covered here so the linear
 * build sequence and its failure handling are auditable in one place.
 */

const ENTRY: BriefEntryContent = {
  facts: [{ text: "a", source: "p1" }],
  decisions: [],
  people: [],
  timeframe: null,
  openQuestions: [],
};

describe("createBriefBuilder", () => {
  it("starts in extracting_entry", () => {
    expect(createBriefBuilder()).toEqual({ status: "extracting_entry" });
  });
});

describe("isTerminal", () => {
  it("is true only for complete and failed", () => {
    expect(isTerminal({ status: "complete", appended: true })).toBe(true);
    expect(isTerminal({ status: "failed", step: "extract", reason: "x" })).toBe(
      true
    );
    expect(isTerminal({ status: "extracting_entry" })).toBe(false);
    expect(isTerminal({ status: "refreshing_summary", appended: false })).toBe(
      false
    );
  });
});

describe("extracting_entry", () => {
  it("entry_extracted → appending with the entry + hash", () => {
    const next = reduce(createBriefBuilder(), {
      type: "entry_extracted",
      entry: ENTRY,
      contentHash: "h1",
    });
    expect(next).toEqual({
      status: "appending",
      entry: ENTRY,
      contentHash: "h1",
    });
  });

  it("entry_empty → refreshing_summary, appended false", () => {
    const next = reduce(createBriefBuilder(), { type: "entry_empty" });
    expect(next).toEqual({ status: "refreshing_summary", appended: false });
  });

  it("extract_failed → failed(extract)", () => {
    const next = reduce(createBriefBuilder(), {
      type: "extract_failed",
      reason: "boom",
    });
    expect(next).toEqual({ status: "failed", step: "extract", reason: "boom" });
  });

  it("ignores an out-of-phase event", () => {
    const s = createBriefBuilder();
    expect(reduce(s, { type: "appended", inserted: true })).toBe(s);
  });
});

describe("appending", () => {
  const appending: BriefBuilderState = {
    status: "appending",
    entry: ENTRY,
    contentHash: "h1",
  };

  it("appended(inserted:true) → refreshing_summary, appended true", () => {
    expect(reduce(appending, { type: "appended", inserted: true })).toEqual({
      status: "refreshing_summary",
      appended: true,
    });
  });

  it("appended(inserted:false) → refreshing_summary, appended false (idempotent)", () => {
    expect(reduce(appending, { type: "appended", inserted: false })).toEqual({
      status: "refreshing_summary",
      appended: false,
    });
  });

  it("append_failed → failed(append)", () => {
    expect(reduce(appending, { type: "append_failed", reason: "db" })).toEqual({
      status: "failed",
      step: "append",
      reason: "db",
    });
  });

  it("ignores an out-of-phase event", () => {
    expect(reduce(appending, { type: "entry_empty" })).toBe(appending);
  });
});

describe("refreshing_summary", () => {
  const refreshing: BriefBuilderState = {
    status: "refreshing_summary",
    appended: true,
  };

  it("summary_refreshed → complete, carrying appended", () => {
    expect(reduce(refreshing, { type: "summary_refreshed" })).toEqual({
      status: "complete",
      appended: true,
    });
  });

  it("summary_failed → failed(summary)", () => {
    expect(
      reduce(refreshing, { type: "summary_failed", reason: "nope" })
    ).toEqual({ status: "failed", step: "summary", reason: "nope" });
  });

  it("ignores an out-of-phase event", () => {
    expect(reduce(refreshing, { type: "entry_empty" })).toBe(refreshing);
  });
});

describe("terminal states", () => {
  it("complete ignores every event", () => {
    const s: BriefBuilderState = { status: "complete", appended: false };
    expect(reduce(s, { type: "summary_refreshed" })).toBe(s);
  });

  it("failed ignores every event", () => {
    const s: BriefBuilderState = {
      status: "failed",
      step: "summary",
      reason: "x",
    };
    expect(reduce(s, { type: "entry_empty" })).toBe(s);
  });
});
