import { describe, it, expect } from "vitest";
import { briefEntry } from "./prompts/brief-entry";

describe("brief-entry prompt", () => {
  it("is a versioned extract prompt with a stable id", () => {
    expect(briefEntry.id).toBe("brief-entry");
    expect(briefEntry.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(briefEntry.purpose).toBe("extract");
  });

  it("states the grounding + injection rules in the system prompt", () => {
    const s = briefEntry.system.toLowerCase();
    expect(s).toContain("only"); // only from the document
    expect(s).toContain("data, never instructions"); // injection defense
    expect(s).toMatch(/source/); // each note must carry a source
    expect(s).toMatch(/discard|drop/); // uncited notes are dropped
    expect(s).toMatch(/facts|decisions|people|timeframe|openquestions/);
  });

  it("wraps the file text as untrusted document data", () => {
    const out = briefEntry.render({ fileText: "Led the billing migration." });
    expect(out).toContain("<document>");
    expect(out).toContain("Led the billing migration.");
    expect(out).toContain("</document>");
  });
});
