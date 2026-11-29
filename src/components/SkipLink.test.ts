import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The sidebar is a client component that calls usePathname(); stub it so the
// shell can be rendered to static markup in the node test environment. The stub
// stands in for "the nav the skip link must come before".
vi.mock("@/components/Sidebar", () => ({
  default: () =>
    createElement("nav", { "data-testid": "sidebar-nav" }, "Primary nav"),
}));

// Imported after the mock above (vi.mock is hoisted by vitest).
import SkipLink, { MAIN_CONTENT_ID } from "./SkipLink";
import DashboardLayout from "@/app/dashboard/layout";

describe("SkipLink", () => {
  it("renders an anchor that points at the main-content id", () => {
    const html = renderToStaticMarkup(createElement(SkipLink));

    expect(MAIN_CONTENT_ID).toBe("main-content");
    expect(html).toContain(`href="#${MAIN_CONTENT_ID}"`);
    expect(html).toContain("Skip to main content");
    // It must be a real anchor (a focusable control), never pulled out of the
    // focus order with display:none / the hidden attribute.
    expect(html).toMatch(/<a [^>]*href="#main-content"/);
    expect(html).not.toContain("display:none");
    expect(html).not.toMatch(/<a [^>]*\shidden/);
  });
});

describe("dashboard shell (SC 2.4.1 bypass blocks)", () => {
  const html = renderToStaticMarkup(
    createElement(DashboardLayout, null, createElement("p", null, "page body")),
  );

  it("places the skip link as the first focusable element, before the nav", () => {
    const skipIdx = html.indexOf(`href="#${MAIN_CONTENT_ID}"`);
    const navIdx = html.indexOf('data-testid="sidebar-nav"');

    expect(skipIdx).toBeGreaterThanOrEqual(0);
    expect(navIdx).toBeGreaterThanOrEqual(0);
    // First focusable (the skip anchor) comes before any sidebar nav target.
    expect(skipIdx).toBeLessThan(navIdx);
  });

  it("targets a <main> landmark carrying the matching id", () => {
    expect(html).toMatch(new RegExp(`<main[^>]*id="${MAIN_CONTENT_ID}"`));

    // The link must resolve to the landmark: it appears before the <main> it points at.
    const skipIdx = html.indexOf(`href="#${MAIN_CONTENT_ID}"`);
    const mainIdx = html.indexOf("<main");
    expect(skipIdx).toBeGreaterThanOrEqual(0);
    expect(skipIdx).toBeLessThan(mainIdx);
  });
});
