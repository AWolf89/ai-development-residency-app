// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import AddLearningMomentDialogButton from "./AddLearningMomentDialogButton";
import { saveLearningMomentAction } from "@/app/dashboard/learning-moments/actions";

// Card 38 (PR-T3): the Learning section's "+ Add" control opens the EXISTING learning-
// moment capture form in a dialog, pre-scoped to this project. The create Server Action
// is mocked so the server/supabase import chain never loads in jsdom, and so the HITL
// critical path can assert it is called zero times on cancel.
vi.mock("@/app/dashboard/learning-moments/actions", () => ({
  saveLearningMomentAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

const PROJECT_ID = "22222222-2222-2222-2222-222222222222";

function renderButton() {
  return render(
    <AddLearningMomentDialogButton
      projectId={PROJECT_ID}
      files={[]}
      roles={[]}
    />
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AddLearningMomentDialogButton (card 38 / PR-T3)", () => {
  it("uses the quiet text-button tier, not a chip (AC: control tier)", () => {
    renderButton();
    const button = screen.getByRole("button", { name: /add learning moment/i });
    expect(button.className).toContain("MuiButton-text");
    expect(button.className).not.toContain("MuiChip");
  });

  it("does not show the capture form until the control is clicked", () => {
    renderButton();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText(/the situation/i)).toBeNull();
  });

  it("opens a labelled dialog containing the existing capture form", () => {
    renderButton();
    fireEvent.click(
      screen.getByRole("button", { name: /add learning moment/i })
    );

    expect(screen.getByRole("dialog")).toBeTruthy();
    // It is the REAL CaptureForm (its adaptive prompt + the situation field).
    expect(screen.getByLabelText(/the situation/i)).toBeTruthy();
  });

  it("pre-scopes the embedded form to this project (hidden project_id)", () => {
    renderButton();
    fireEvent.click(
      screen.getByRole("button", { name: /add learning moment/i })
    );

    const hidden = document.querySelector(
      'input[name="project_id"]'
    ) as HTMLInputElement | null;
    expect(hidden).not.toBeNull();
    expect(hidden?.value).toBe(PROJECT_ID);
  });

  it("writes nothing when the add dialog is cancelled (HITL critical path)", async () => {
    renderButton();
    fireEvent.click(
      screen.getByRole("button", { name: /add learning moment/i })
    );
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(saveLearningMomentAction).toHaveBeenCalledTimes(0);
  });

  it("submitting the embedded form reaches the existing create action (seam)", async () => {
    renderButton();
    fireEvent.click(
      screen.getByRole("button", { name: /add learning moment/i })
    );

    fireEvent.change(screen.getByLabelText(/the situation/i), {
      target: { value: "Joined a new codebase" },
    });
    fireEvent.change(screen.getByLabelText(/what you learned/i), {
      target: { value: "The build system" },
    });
    fireEvent.change(screen.getByLabelText(/how long it took/i), {
      target: { value: "one week" },
    });
    fireEvent.change(screen.getByLabelText(/the result/i), {
      target: { value: "Shipped my first PR" },
    });

    fireEvent.click(
      screen.getByRole("button", { name: /save learning moment/i })
    );

    await waitFor(() =>
      expect(saveLearningMomentAction).toHaveBeenCalledTimes(1)
    );
  });
});
