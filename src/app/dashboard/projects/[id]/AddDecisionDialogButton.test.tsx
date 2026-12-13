// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import AddDecisionDialogButton from "./AddDecisionDialogButton";
import { saveDecisionRecordAction } from "@/lib/decision-records/actions";

// Card 38 (PR-T3): the in-section "+ Add" control opens the EXISTING decision-record
// create form in a dialog, pre-scoped to this project. A claim is a projection over a
// decision record (ADR-0015), so "+ Add claim" opens the same form — this component
// backs both the Decisions and the Claims section. The create Server Action is mocked
// so the server/supabase import chain never loads in jsdom, and so the HITL critical
// path can assert it is called zero times on cancel.
vi.mock("@/lib/decision-records/actions", () => ({
  saveDecisionRecordAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

const PROJECT_ID = "11111111-1111-1111-1111-111111111111";

function renderButton(label = "+ Add decision") {
  return render(
    <AddDecisionDialogButton
      label={label}
      projectId={PROJECT_ID}
      files={[]}
      projects={[{ id: PROJECT_ID, name: "Migration project" }]}
    />
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AddDecisionDialogButton (card 38 / PR-T3)", () => {
  it("uses the quiet text-button tier, not a chip (AC: control tier)", () => {
    renderButton();
    const button = screen.getByRole("button", { name: /add decision/i });
    expect(button.className).toContain("MuiButton-text");
    expect(button.className).not.toContain("MuiChip");
  });

  it("does not show the create form until the control is clicked", () => {
    renderButton();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText(/^title/i)).toBeNull();
  });

  it("opens a labelled dialog containing the existing decision-record form", () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: /add decision/i }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeTruthy();
    // It is the REAL DecisionRecordForm (its Title field and two-step Review gate),
    // not a reimplemented write path.
    expect(screen.getByLabelText(/^title/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /review/i })).toBeTruthy();
  });

  it("supports a distinct label so the Claims section can reuse it as '+ Add claim'", () => {
    renderButton("+ Add claim");
    expect(screen.getByRole("button", { name: /add claim/i })).toBeTruthy();
  });

  it("pre-scopes the embedded form to this project (hidden project_id)", () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: /add decision/i }));

    const hidden = document.querySelector(
      'input[name="project_id"]'
    ) as HTMLInputElement | null;
    expect(hidden).not.toBeNull();
    expect(hidden?.value).toBe(PROJECT_ID);
  });

  it("writes nothing when the add dialog is cancelled (HITL critical path)", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: /add decision/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(saveDecisionRecordAction).toHaveBeenCalledTimes(0);
  });

  it("submitting the embedded form reaches the existing create action (seam)", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: /add decision/i }));

    fireEvent.change(screen.getByLabelText(/^title/i), {
      target: { value: "Chose Postgres" },
    });
    fireEvent.change(screen.getByLabelText(/^situation/i), {
      target: { value: "Needed a datastore" },
    });
    fireEvent.change(screen.getByLabelText(/^decision/i), {
      target: { value: "Picked Supabase Postgres" },
    });
    fireEvent.change(screen.getByLabelText(/^outcome/i), {
      target: { value: "Shipped on time" },
    });
    // The Source select is required to pass the client Review gate.
    fireEvent.mouseDown(screen.getByRole("combobox", { name: /source/i }));
    fireEvent.click(screen.getByRole("option", { name: /self-reported/i }));

    fireEvent.click(screen.getByRole("button", { name: /review/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm & save/i }));

    await waitFor(() =>
      expect(saveDecisionRecordAction).toHaveBeenCalledTimes(1)
    );
  });
});
