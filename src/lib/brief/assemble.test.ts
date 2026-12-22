import { describe, it, expect } from "vitest";
import {
  assembleSummary,
  capBriefForPrompt,
  contentHash,
  fingerprintEntries,
  stableHash,
} from "./assemble";
import type { BriefEntryContent, BriefEntryRecord } from "./types";

/**
 * Deterministic assembler + hashing tests (card 37.2, ADR-0039). These pin the no-detail-loss
 * property of the VIEW: every live entry's notes appear in the summary, so the readable picture
 * grows with each file and never degrades.
 */

function entry(
  id: string,
  content: Partial<BriefEntryContent>,
  createdAt = "2024-01-01"
): BriefEntryRecord {
  return {
    id,
    projectId: "proj",
    sourceFileId: `file-${id}`,
    content: {
      facts: [],
      decisions: [],
      people: [],
      timeframe: null,
      openQuestions: [],
      ...content,
    },
    contentHash: `hash-${id}`,
    supersededAt: null,
    createdAt,
  };
}

describe("stableHash", () => {
  it("is deterministic and differs on different input", () => {
    expect(stableHash("abc")).toBe(stableHash("abc"));
    expect(stableHash("abc")).not.toBe(stableHash("abd"));
    expect(stableHash("")).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("contentHash", () => {
  it("is stable for equal content and differs when a note changes", () => {
    const a: BriefEntryContent = {
      facts: [{ text: "x", source: "p1" }],
      decisions: [],
      people: [],
      timeframe: null,
      openQuestions: [],
    };
    const b: BriefEntryContent = { ...a, facts: [{ text: "y", source: "p1" }] };
    expect(contentHash(a)).toBe(contentHash(a));
    expect(contentHash(a)).not.toBe(contentHash(b));
  });

  it("distinguishes a timeframe note from none", () => {
    const base: BriefEntryContent = {
      facts: [],
      decisions: [],
      people: [],
      timeframe: null,
      openQuestions: [],
    };
    const withTf = { ...base, timeframe: { text: "2024", source: "p1" } };
    expect(contentHash(base)).not.toBe(contentHash(withTf));
  });
});

describe("fingerprintEntries", () => {
  it("is order-independent over the entry set", () => {
    const a = [
      { id: "1", contentHash: "h1" },
      { id: "2", contentHash: "h2" },
    ];
    const b = [
      { id: "2", contentHash: "h2" },
      { id: "1", contentHash: "h1" },
    ];
    expect(fingerprintEntries(a)).toBe(fingerprintEntries(b));
  });

  it("changes when an entry's content hash changes (staleness signal)", () => {
    const before = [{ id: "1", contentHash: "h1" }];
    const after = [{ id: "1", contentHash: "h2" }];
    expect(fingerprintEntries(before)).not.toBe(fingerprintEntries(after));
  });

  it("changes when an entry is removed (tombstoned)", () => {
    const before = [
      { id: "1", contentHash: "h1" },
      { id: "2", contentHash: "h2" },
    ];
    const after = [{ id: "1", contentHash: "h1" }];
    expect(fingerprintEntries(before)).not.toBe(fingerprintEntries(after));
  });
});

describe("assembleSummary", () => {
  it("returns empty string for no entries", () => {
    expect(assembleSummary([])).toBe("");
  });

  it("includes every live entry's notes under grouped sections (no detail loss)", () => {
    const entries = [
      entry("1", {
        facts: [{ text: "Billing migration project", source: "p1" }],
      }),
      entry("2", {
        decisions: [{ text: "Chose Stripe over Braintree", source: "p2" }],
        people: [{ text: "Led by Dana (PM)", source: "p2" }],
      }),
      entry("3", {
        facts: [{ text: "Served 40k customers", source: "p3" }],
        openQuestions: [{ text: "Phase 2 scope undecided", source: "p3" }],
      }),
    ];
    const summary = assembleSummary(entries);
    expect(summary).toContain("3 file(s) analysed");
    // Every note from every entry survives.
    expect(summary).toContain("Billing migration project");
    expect(summary).toContain("Chose Stripe over Braintree");
    expect(summary).toContain("Led by Dana (PM)");
    expect(summary).toContain("Served 40k customers");
    expect(summary).toContain("Phase 2 scope undecided");
    expect(summary).toContain("Key facts:");
    expect(summary).toContain("Decisions made:");
    expect(summary).toContain("People involved:");
    expect(summary).toContain("Open questions:");
  });

  it("collects timeframes into their own section and de-duplicates exact text", () => {
    const entries = [
      entry("1", {
        facts: [{ text: "Same fact", source: "p1" }],
        timeframe: { text: "2024", source: "p1" },
      }),
      entry("2", {
        facts: [{ text: "Same fact", source: "p2" }], // duplicate text, kept once
        timeframe: { text: "2024", source: "p2" }, // duplicate timeframe, kept once
      }),
    ];
    const summary = assembleSummary(entries);
    expect(summary).toContain("Timeframe:");
    // "Same fact" appears exactly once.
    expect(summary.match(/Same fact/g)).toHaveLength(1);
    expect(summary.match(/2024/g)).toHaveLength(1);
  });

  it("omits source pointers from the readable text (brief is never a citation source)", () => {
    const summary = assembleSummary([
      entry("1", { facts: [{ text: "A fact", source: "p.7 secret pointer" }] }),
    ]);
    expect(summary).toContain("A fact");
    expect(summary).not.toContain("p.7 secret pointer");
  });
});

describe("capBriefForPrompt", () => {
  it("returns the summary unchanged when within the cap", () => {
    expect(capBriefForPrompt("short", 100)).toBe("short");
  });

  it("truncates on whole lines and appends a note when over the cap", () => {
    const long = Array.from({ length: 50 }, (_, i) => `line ${i}`).join("\n");
    const capped = capBriefForPrompt(long, 40);
    expect(capped.length).toBeLessThanOrEqual(long.length);
    expect(capped).toContain("brief truncated");
  });
});
