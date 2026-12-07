import { describe, it, expect } from "vitest";
import { priorityBand } from "./presentation";
import { KIND_PRIORITY } from "./types";

describe("priorityBand", () => {
  it("bands integrity risks (<=30) as High", () => {
    expect(priorityBand(10)).toEqual({ label: "High", tone: "orange" });
    expect(priorityBand(30)).toEqual({ label: "High", tone: "orange" });
  });

  it("bands evidence gaps (31..55) as Med", () => {
    expect(priorityBand(40)).toEqual({ label: "Med", tone: "blue" });
    expect(priorityBand(55)).toEqual({ label: "Med", tone: "blue" });
  });

  it("bands nudges (>55) as Low", () => {
    expect(priorityBand(60)).toEqual({ label: "Low", tone: "gray" });
    expect(priorityBand(70)).toEqual({ label: "Low", tone: "gray" });
  });

  it("maps every real kind priority to a band", () => {
    for (const priority of Object.values(KIND_PRIORITY)) {
      expect(["High", "Med", "Low"]).toContain(priorityBand(priority).label);
    }
  });
});
