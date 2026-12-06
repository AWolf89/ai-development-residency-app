import { describe, it, expect } from "vitest";
import { careerSummarySchema, SUMMARY_MAX_CHARS } from "./types";

describe("careerSummarySchema", () => {
  it("accepts a normal paragraph and trims it", () => {
    const parsed = careerSummarySchema.parse({
      summary: "  A grounded summary.  ",
    });
    expect(parsed.summary).toBe("A grounded summary.");
  });

  it("rejects an empty summary (never passes as 'generated')", () => {
    expect(careerSummarySchema.safeParse({ summary: "" }).success).toBe(false);
    expect(careerSummarySchema.safeParse({ summary: "   " }).success).toBe(
      false
    );
  });

  it("rejects a runaway reply over the max length", () => {
    const tooLong = "x".repeat(SUMMARY_MAX_CHARS + 1);
    expect(careerSummarySchema.safeParse({ summary: tooLong }).success).toBe(
      false
    );
  });

  it("rejects a missing summary field", () => {
    expect(careerSummarySchema.safeParse({}).success).toBe(false);
  });
});
