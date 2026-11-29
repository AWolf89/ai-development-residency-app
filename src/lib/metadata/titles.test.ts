import { describe, expect, it } from "vitest";
import {
  APP_NAME,
  STATIC_TITLES,
  TITLE_TEMPLATE,
  editTitle,
  reviewTitle,
} from "./titles";

describe("page titles (WCAG SC 2.4.2)", () => {
  const values = Object.values(STATIC_TITLES);

  it("gives every fixed route a non-empty title", () => {
    for (const title of values) {
      expect(title.trim().length).toBeGreaterThan(0);
    }
  });

  it("keeps every fixed-route title distinct", () => {
    expect(new Set(values).size).toBe(values.length);
  });

  it("formats the template as `Page · App`", () => {
    expect(TITLE_TEMPLATE).toBe(`%s · ${APP_NAME}`);
    expect(TITLE_TEMPLATE.replace("%s", STATIC_TITLES.gapCheck)).toBe(
      "Gap check · Career Evidence Agent"
    );
  });

  it("titles dynamic edit/review pages by their entity", () => {
    expect(editTitle("Payments migration")).toBe("Edit Payments migration");
    expect(reviewTitle("Chose Postgres")).toBe("Review Chose Postgres");
  });

  it("does not collide a dynamic title with a fixed one", () => {
    // Edit/review titles are entity-prefixed, so they can never equal a static title.
    expect(values).not.toContain(editTitle("Projects"));
    expect(values).not.toContain(reviewTitle("Review claims"));
  });
});
