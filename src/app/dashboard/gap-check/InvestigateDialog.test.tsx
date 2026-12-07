// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import InvestigateDialog from "./InvestigateDialog";
import type { Finding } from "@/lib/investigation/types";

// The dialog drives the Evidence Investigation Agent through its Server Actions; mock them
// (and the router) so the test exercises the modal's rendering without the server/supabase
// import chain. `startInvestigationAction` is overridden per-test to return the finding shape
// under test.
const startInvestigationAction = vi.fn();
const acceptFindingAction = vi.fn();
const rejectFindingAction = vi.fn();

vi.mock("@/lib/investigation/actions", () => ({
  startInvestigationAction: (...args: unknown[]) =>
    startInvestigationAction(...args),
  acceptFindingAction: (...args: unknown[]) => acceptFindingAction(...args),
  rejectFindingAction: (...args: unknown[]) => rejectFindingAction(...args),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/idempotency/request-id", () => ({
  newRequestId: () => "req-test",
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const requirement = { id: "req-1", text: "Lead a cross-functional project" };

function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    requirementId: "req-1",
    verdict: "met",
    rationale: "Demonstrated by the attached report.",
    citations: [{ source: "evidence", id: "e1", title: "Quarterly report" }],
    confidence: "high",
    searchCount: 2,
    ...overrides,
  };
}

async function openWith(finding: Finding) {
  startInvestigationAction.mockResolvedValue({ finding });
  render(<InvestigateDialog requirement={requirement} targetRoleId="role-1" />);
  fireEvent.click(
    screen.getByRole("button", { name: `Investigate: ${requirement.text}` })
  );
  await screen.findByText(finding.rationale);
}

describe("InvestigateDialog null-evidence rendering (audit F6)", () => {
  it("shows Unverified — not Development opportunity · High confidence — for a nothing-found result", async () => {
    // A budget-exhausted investigation: gap verdict, no citations, but confidence carried
    // over as "high" from an earlier step — the contradiction the card reports.
    await openWith(
      makeFinding({
        verdict: "gap",
        citations: [],
        confidence: "high",
        rationale: "No substantiating evidence was found.",
      })
    );

    expect(screen.getByText("Unverified")).toBeTruthy();
    expect(screen.queryByText("Development opportunity")).toBeNull();
    expect(screen.getByText("No supporting evidence was found.")).toBeTruthy();
    // No confidence label at all, and never "High", for a nothing-found result.
    expect(screen.queryByText(/Confidence:/)).toBeNull();
    expect(screen.queryByText(/High/)).toBeNull();
    // The honest provenance line stays.
    expect(screen.getByText(/2 searches run/)).toBeTruthy();
  });

  it("leaves a genuinely cited met result unchanged (Demonstrated + confidence)", async () => {
    await openWith(makeFinding({ verdict: "met", confidence: "high" }));

    expect(screen.getByText("Demonstrated")).toBeTruthy();
    expect(screen.getByText("Quarterly report")).toBeTruthy();
    expect(screen.getByText(/Confidence: High/)).toBeTruthy();
    expect(screen.getByText(/2 searches run/)).toBeTruthy();
  });
});
