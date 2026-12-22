import { describe, it, expect, vi } from "vitest";
import { resolveBriefOrFallbackContext } from "./context";

/**
 * Consumption-resolution tests (card 37.5, ADR-0039): prefer the persisted brief, fall back to the
 * card-36 derive-on-read snapshot, and degrade to null when neither is available.
 */

describe("resolveBriefOrFallbackContext", () => {
  it("prefers the persisted brief and caps it", async () => {
    const result = await resolveBriefOrFallbackContext({
      loadBriefSummary: async () => "BRIEF",
      loadFallbackContext: async () => "FALLBACK",
    });
    expect(result.source).toBe("brief");
    expect(result.context).toBe("BRIEF");
  });

  it("caps an over-long brief", async () => {
    const long = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n");
    const result = await resolveBriefOrFallbackContext({
      loadBriefSummary: async () => long,
      loadFallbackContext: async () => null,
      maxChars: 50,
    });
    expect(result.source).toBe("brief");
    expect(result.context!.length).toBeLessThan(long.length);
    expect(result.context).toContain("brief truncated");
  });

  it("falls back to derive-on-read when there is no brief", async () => {
    const result = await resolveBriefOrFallbackContext({
      loadBriefSummary: async () => null,
      loadFallbackContext: async () => "FALLBACK",
    });
    expect(result.source).toBe("fallback");
    expect(result.context).toBe("FALLBACK");
  });

  it("falls back when the brief load throws", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await resolveBriefOrFallbackContext({
      loadBriefSummary: async () => {
        throw new Error("db down");
      },
      loadFallbackContext: async () => "FALLBACK",
    });
    expect(result.source).toBe("fallback");
    spy.mockRestore();
  });

  it("returns none when neither is available", async () => {
    const result = await resolveBriefOrFallbackContext({
      loadBriefSummary: async () => "   ",
      loadFallbackContext: async () => null,
    });
    expect(result).toEqual({ source: "none", context: null });
  });

  it("returns none when the fallback also throws", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await resolveBriefOrFallbackContext({
      loadBriefSummary: async () => null,
      loadFallbackContext: async () => {
        throw new Error("hub down");
      },
    });
    expect(result).toEqual({ source: "none", context: null });
    spy.mockRestore();
  });
});
