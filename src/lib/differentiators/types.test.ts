import { describe, it, expect } from "vitest";
import {
  differentiatorGenerationSchema,
  differentiatorSchema,
  storedDifferentiatorsSchema,
  storedRejectedSchema,
  DIFFERENTIATOR_MAX_CHARS,
} from "./types";

describe("differentiatorGenerationSchema", () => {
  it("accepts phrases that cite 1-based evidence numbers", () => {
    const parsed = differentiatorGenerationSchema.parse({
      differentiators: [{ text: "Cross-team delivery", evidence: [1, 2] }],
    });
    expect(parsed.differentiators[0].evidence).toEqual([1, 2]);
  });

  it("rejects empty text", () => {
    expect(
      differentiatorGenerationSchema.safeParse({
        differentiators: [{ text: "", evidence: [1] }],
      }).success
    ).toBe(false);
  });

  it("rejects a differentiator with no cited evidence", () => {
    expect(
      differentiatorGenerationSchema.safeParse({
        differentiators: [{ text: "Ungrounded", evidence: [] }],
      }).success
    ).toBe(false);
  });

  it("rejects text over the max length", () => {
    expect(
      differentiatorGenerationSchema.safeParse({
        differentiators: [
          { text: "x".repeat(DIFFERENTIATOR_MAX_CHARS + 1), evidence: [1] },
        ],
      }).success
    ).toBe(false);
  });

  it("rejects non-positive and non-integer evidence numbers", () => {
    expect(
      differentiatorGenerationSchema.safeParse({
        differentiators: [{ text: "x", evidence: [0] }],
      }).success
    ).toBe(false);
    expect(
      differentiatorGenerationSchema.safeParse({
        differentiators: [{ text: "x", evidence: [1.5] }],
      }).success
    ).toBe(false);
  });
});

describe("differentiatorSchema", () => {
  it("requires at least one resolved evidence ref", () => {
    expect(
      differentiatorSchema.safeParse({ text: "x", evidence: [] }).success
    ).toBe(false);
    expect(
      differentiatorSchema.safeParse({
        text: "x",
        evidence: [{ claimId: "c1", title: "A" }],
      }).success
    ).toBe(true);
  });
});

describe("stored defensive parses", () => {
  it("falls back to [] for malformed stored differentiators", () => {
    expect(storedDifferentiatorsSchema.parse("garbage")).toEqual([]);
    expect(storedDifferentiatorsSchema.parse([{ text: "x" }])).toEqual([]);
  });

  it("keeps well-formed stored differentiators", () => {
    const good = [{ text: "x", evidence: [{ claimId: "c1", title: "A" }] }];
    expect(storedDifferentiatorsSchema.parse(good)).toEqual(good);
  });

  it("falls back to [] for malformed stored rejections", () => {
    expect(storedRejectedSchema.parse({ not: "an array" })).toEqual([]);
    expect(storedRejectedSchema.parse(["a", "b"])).toEqual(["a", "b"]);
  });
});
