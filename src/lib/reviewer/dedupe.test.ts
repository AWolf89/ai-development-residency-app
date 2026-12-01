import { describe, it, expect } from "vitest";
import type { Citation } from "@/lib/rag/types";
import type { ReviewFlag } from "./types";
import { dedupeFlags, issueGroup } from "./dedupe";

const flag = (over: Partial<ReviewFlag> = {}): ReviewFlag => ({
  dimension: "specificity",
  severity: "caution",
  targetField: "outcome",
  message: "Too vague to be credible.",
  citations: [],
  disposition: "pending",
  ...over,
});

const cite: Citation = {
  source: "decision_record",
  id: "c1",
  title: "Evidence",
};

describe("issueGroup", () => {
  it("groups support and accuracy under grounding", () => {
    expect(issueGroup("support")).toBe(issueGroup("accuracy"));
  });

  it("groups specificity and completeness under quality", () => {
    expect(issueGroup("specificity")).toBe(issueGroup("completeness"));
  });

  it("keeps grounding and quality as distinct groups", () => {
    expect(issueGroup("support")).not.toBe(issueGroup("specificity"));
  });
});

describe("dedupeFlags", () => {
  it("returns the list unchanged when nothing collides", () => {
    const flags = [
      flag({ dimension: "support", targetField: "decision" }),
      flag({ dimension: "specificity", targetField: "outcome" }),
    ];
    expect(dedupeFlags(flags)).toEqual(flags);
  });

  it("collapses an unsupported + overstatement pair on one span to the stronger flag", () => {
    // The card's BDD: one phrase triggers "Unsupported claim" (support) AND
    // "Possible overstatement" (accuracy) on the same field.
    const unsupported = flag({
      dimension: "support",
      severity: "caution",
      targetField: "decision",
      message: "Unsupported claim — no evidence that you personally wrote it.",
    });
    const overstatement = flag({
      dimension: "accuracy",
      severity: "serious",
      targetField: "decision",
      message: "Possible overstatement — the record says 'designed'.",
      citations: [cite],
    });
    const out = dedupeFlags([unsupported, overstatement]);
    expect(out).toHaveLength(1);
    // Strongest severity survives, with its own message and citations.
    expect(out[0].severity).toBe("serious");
    expect(out[0].message).toBe(overstatement.message);
    expect(out[0].citations).toEqual([cite]);
  });

  it("collapses too-vague + missing-detail on one span to a single flag", () => {
    const tooVague = flag({
      dimension: "specificity",
      severity: "caution",
      targetField: "outcome",
      message: "Too vague — 'zero duplicate charges' lacks a baseline.",
    });
    const missingDetail = flag({
      dimension: "completeness",
      severity: "info",
      targetField: "outcome",
      message: "Missing detail — over what period?",
    });
    const out = dedupeFlags([tooVague, missingDetail]);
    expect(out).toHaveLength(1);
    expect(out[0].severity).toBe("caution");
    expect(out[0].message).toBe(tooVague.message);
  });

  it("keeps a grounding flag and a quality flag on the same span separate", () => {
    const grounding = flag({
      dimension: "support",
      severity: "caution",
      targetField: "outcome",
      message: "No evidence for the outcome.",
    });
    const quality = flag({
      dimension: "specificity",
      severity: "caution",
      targetField: "outcome",
      message: "The outcome is vaguely worded.",
    });
    const out = dedupeFlags([grounding, quality]);
    expect(out).toHaveLength(2);
  });

  it("keeps same-group flags on different spans separate", () => {
    const out = dedupeFlags([
      flag({ dimension: "support", targetField: "decision" }),
      flag({ dimension: "accuracy", targetField: "outcome" }),
    ]);
    expect(out).toHaveLength(2);
  });

  it("on a severity tie prefers the flag that carries citations", () => {
    const uncited = flag({
      dimension: "support",
      severity: "caution",
      targetField: "decision",
      message: "Unsupported.",
      citations: [],
    });
    const cited = flag({
      dimension: "accuracy",
      severity: "caution",
      targetField: "decision",
      message: "Overstated versus the evidence.",
      citations: [cite],
    });
    const out = dedupeFlags([uncited, cited]);
    expect(out).toHaveLength(1);
    expect(out[0].message).toBe(cited.message);
  });

  it("on a full tie keeps the earliest flag (stable)", () => {
    const first = flag({
      dimension: "specificity",
      severity: "caution",
      targetField: "outcome",
      message: "First.",
    });
    const second = flag({
      dimension: "completeness",
      severity: "caution",
      targetField: "outcome",
      message: "Second.",
    });
    const out = dedupeFlags([first, second]);
    expect(out).toHaveLength(1);
    expect(out[0].message).toBe("First.");
  });

  it("preserves first-appearance order of the surviving flags", () => {
    const out = dedupeFlags([
      flag({ dimension: "support", targetField: "decision", message: "A" }),
      flag({ dimension: "specificity", targetField: "outcome", message: "B" }),
      flag({
        dimension: "accuracy",
        targetField: "decision",
        severity: "serious",
        message: "A2",
      }),
    ]);
    expect(out.map((f) => f.targetField)).toEqual(["decision", "outcome"]);
    expect(out[0].message).toBe("A2"); // stronger decision flag won its group
  });

  it("does not mutate the input array or its flags", () => {
    const input = [
      flag({
        dimension: "support",
        severity: "caution",
        targetField: "decision",
      }),
      flag({
        dimension: "accuracy",
        severity: "serious",
        targetField: "decision",
      }),
    ];
    const snapshot = JSON.parse(JSON.stringify(input));
    dedupeFlags(input);
    expect(input).toEqual(snapshot);
  });
});
