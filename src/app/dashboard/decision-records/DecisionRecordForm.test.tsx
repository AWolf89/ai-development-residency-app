// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  within,
} from "@testing-library/react";
import DecisionRecordForm from "./DecisionRecordForm";
import { REQUIRED_FIELDS } from "@/lib/decision-records/validation";

// The form holds a reference to the Server Action for `useActionState`, but this
// test never submits to it (it exercises the client-side "Review" gate), so the
// action is mocked to keep the server/supabase import chain out of jsdom.
vi.mock("@/lib/decision-records/actions", () => ({
  saveDecisionRecordAction: vi.fn(),
}));

afterEach(() => cleanup());

describe("DecisionRecordForm — error identification (A11Y-6 / WCAG 3.3.1)", () => {
  function renderForm() {
    return render(<DecisionRecordForm files={[]} projects={[]} />);
  }

  it("on empty submit, lists every required-field error in a summary", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /review/i }));

    // The error summary is announced (role="alert") and names every field.
    const summary = screen.getByRole("alert");
    const items = within(summary).getAllByRole("listitem");
    expect(items).toHaveLength(REQUIRED_FIELDS.length);

    // Each item links to the corresponding field (so it can be focused).
    const links = within(summary).getAllByRole("link");
    expect(links).toHaveLength(REQUIRED_FIELDS.length);
    for (const field of REQUIRED_FIELDS) {
      expect(links.some((a) => a.getAttribute("href") === `#dr-${field}`)).toBe(
        true
      );
    }
  });

  it("marks every required field invalid at once (aria-invalid)", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: /review/i }));

    // Text inputs expose aria-invalid="true".
    for (const field of ["title", "situation", "decision", "outcome"]) {
      const control = document.getElementById(`dr-${field}`);
      expect(control, `#dr-${field} exists`).not.toBeNull();
      expect(control?.getAttribute("aria-invalid")).toBe("true");
    }

    // The Source combobox is also flagged invalid and tied to its message.
    const source = document.getElementById("dr-source");
    expect(source?.getAttribute("aria-invalid")).toBe("true");
    expect(source?.getAttribute("aria-describedby")).toBe("dr-source-helper");
  });

  it("does not show an error summary before submit", () => {
    renderForm();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
