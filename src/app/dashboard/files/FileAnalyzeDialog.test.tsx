// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import FileAnalyzeDialog from "./FileAnalyzeDialog";

// A long, multi-clause clarifying question — the kind that used to be truncated when it was the
// MUI TextField `label` (card 18.6).
const LONG_QUESTION =
  "Did you write or lead this product plan, or did you review or receive it from someone else, and which parts were yours?";

// Drive the dialog's first pass to the clarification phase without the server/supabase import chain.
vi.mock("@/lib/file-analysis/actions", () => ({
  analyzeFileAction: vi.fn(async () => ({
    ok: true,
    summary: "",
    questions: [{ text: LONG_QUESTION }],
    tags: [],
  })),
  saveFileTagsAction: vi.fn(),
}));

afterEach(() => cleanup());

describe("FileAnalyzeDialog — clarifying question is not cut off (card 18.6)", () => {
  async function openToQuestions() {
    render(
      <FileAnalyzeDialog
        fileId="f1"
        fileName="Career Evidence Agent2.pdf"
        onSaved={() => {}}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /analyze/i }));
    // The full question text is rendered (as its own label element), not clipped into an input label.
    return screen.findByText(LONG_QUESTION);
  }

  it("renders the full question text as a visible label", async () => {
    const label = await openToQuestions();
    expect(label).toBeTruthy();
  });

  it("associates the answer field with the question via aria-labelledby", async () => {
    const label = await openToQuestions();
    // The textbox is labelled by the question element — so the whole question is its accessible
    // name, and it is not carried on a truncating MUI input label.
    const field = screen.getByRole("textbox", { name: LONG_QUESTION });
    expect(field.getAttribute("aria-labelledby")).toBe(label.id);
  });
});
