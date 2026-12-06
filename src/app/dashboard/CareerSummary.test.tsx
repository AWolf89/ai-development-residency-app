// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import CareerSummary from "./CareerSummary";
import {
  generateCareerSummaryAction,
  saveCareerSummaryAction,
} from "@/lib/career-summary/actions";

// The component calls two Server Actions; mock the module so the server/supabase import chain
// stays out of jsdom and each test controls the outcome.
vi.mock("@/lib/career-summary/actions", () => ({
  generateCareerSummaryAction: vi.fn(),
  saveCareerSummaryAction: vi.fn(),
}));

const mockGenerate = vi.mocked(generateCareerSummaryAction);
const mockSave = vi.mocked(saveCareerSummaryAction);

beforeEach(() => {
  mockGenerate.mockReset();
  mockSave.mockReset();
});
afterEach(() => cleanup());

describe("CareerSummary (build order 46)", () => {
  it("shows a placeholder and no generate button with no evidence and nothing saved (AC3)", () => {
    render(<CareerSummary initialSummary={null} hasEvidence={false} />);

    expect(screen.getByText(/written from your own evidence/i)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Add your first record" })
        .getAttribute("href")
    ).toBe("/dashboard/decision-records/new");
    expect(screen.queryByRole("button", { name: /generate/i })).toBeNull();
  });

  it("generates, lets me edit, and saves only when I accept (AC1/AC2)", async () => {
    mockGenerate.mockResolvedValue({
      ok: true,
      summary: "Drafted from evidence.",
    });
    mockSave.mockResolvedValue({ ok: true });

    render(<CareerSummary initialSummary={null} hasEvidence />);

    fireEvent.click(screen.getByRole("button", { name: "Generate summary" }));

    // The draft appears in an editable field; nothing is saved yet.
    const field = await screen.findByLabelText("Career summary draft");
    expect((field as HTMLTextAreaElement).value).toBe("Drafted from evidence.");
    expect(mockSave).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: "My edited summary." } });
    fireEvent.click(screen.getByRole("button", { name: /accept & save/i }));

    await waitFor(() =>
      expect(mockSave).toHaveBeenCalledWith("My edited summary.")
    );
    // Back to a resting view showing the accepted summary.
    await screen.findByText("My edited summary.");
  });

  it("regenerating a saved summary and failing keeps the saved summary (AC4/AC5)", async () => {
    mockGenerate.mockResolvedValue({
      ok: false,
      kind: "failed",
      error: "Couldn't generate a summary right now. Please try again.",
    });

    render(<CareerSummary initialSummary="My saved summary." hasEvidence />);
    expect(screen.getByText("My saved summary.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));

    // Controlled error, and the previously saved summary is still shown.
    await screen.findByText(/couldn't generate a summary right now/i);
    expect(screen.getByText("My saved summary.")).toBeTruthy();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it("lets me hand-edit a saved summary and accept the edit", async () => {
    mockSave.mockResolvedValue({ ok: true });
    render(<CareerSummary initialSummary="Original." hasEvidence />);

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const field = await screen.findByLabelText("Career summary draft");
    expect((field as HTMLTextAreaElement).value).toBe("Original.");

    fireEvent.change(field, { target: { value: "Edited by hand." } });
    fireEvent.click(screen.getByRole("button", { name: /accept & save/i }));

    await waitFor(() =>
      expect(mockSave).toHaveBeenCalledWith("Edited by hand.")
    );
    await screen.findByText("Edited by hand.");
  });
});
