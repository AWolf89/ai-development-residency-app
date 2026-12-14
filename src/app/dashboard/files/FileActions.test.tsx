// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import FileActions from "./FileActions";

// The three single-step dialogs are tested on their own. Here we only care about FileActions'
// structure (card 56, ADR-0036): one primary action, a covered chip, and the ⋯ override menu —
// so we stub the dialogs to render just their menu-item trigger (as they do in production) and
// skip their server-action import chains.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./FileAnalyzeDialog", () => ({
  default: ({ trigger }: { trigger?: (a: () => void) => unknown }) =>
    (trigger?.(() => {}) as React.ReactNode) ?? null,
}));
vi.mock("./ReconcileDialog", () => ({
  default: ({ trigger }: { trigger?: (a: () => void) => unknown }) =>
    (trigger?.(() => {}) as React.ReactNode) ?? null,
}));
vi.mock("./ProposeRecordsDialog", () => ({
  default: ({ trigger }: { trigger?: (a: () => void) => unknown }) =>
    (trigger?.(() => {}) as React.ReactNode) ?? null,
}));

afterEach(() => cleanup());

function renderActions(covered = false) {
  render(
    <FileActions
      fileId="file-1"
      fileName="plan.pdf"
      projects={[]}
      covered={covered}
    />
  );
}

describe("FileActions — one primary action, no loose buttons (card 56, AC1)", () => {
  it("shows a primary 'Build evidence' linking to the single-file flow", () => {
    renderActions();
    const build = screen.getByRole("link", {
      name: /build evidence for plan\.pdf/i,
    });
    expect(build.getAttribute("href")).toBe("/dashboard/flow?file=file-1");
  });

  it("does not show loose Analyze / Propose / Check buttons before opening the ⋯ menu", () => {
    renderActions();
    // The single steps live under the override, not as primary row buttons.
    expect(screen.queryByRole("menuitem", { name: /analyze/i })).toBeNull();
    expect(
      screen.queryByRole("menuitem", { name: /propose records/i })
    ).toBeNull();
    expect(
      screen.queryByRole("menuitem", { name: /check for conflicts/i })
    ).toBeNull();
  });
});

describe("FileActions — the ⋯ run-one-step override (card 56, AC2)", () => {
  it("opens a menu with Analyze, Check for conflicts and Propose records", () => {
    renderActions();
    fireEvent.click(
      screen.getByRole("button", { name: /more actions for plan\.pdf/i })
    );
    expect(screen.getByRole("menuitem", { name: /analyze/i })).toBeTruthy();
    expect(
      screen.getByRole("menuitem", { name: /check for conflicts/i })
    ).toBeTruthy();
    expect(
      screen.getByRole("menuitem", { name: /propose records/i })
    ).toBeTruthy();
  });
});

describe("FileActions — covered indicator (card 56, AC4)", () => {
  it("reads 'Not started' before any run", () => {
    renderActions(false);
    expect(screen.getByText("Not started")).toBeTruthy();
  });

  it("reads 'Covered' once a run has finished", () => {
    renderActions(true);
    expect(screen.getByText("Covered")).toBeTruthy();
  });
});
