// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import NewProjectButton from "./NewProjectButton";

// The dialog embeds ProjectForm, which holds the Server Action for useActionState;
// this test exercises opening/closing only, so the action and router are mocked to
// keep the server/supabase import chain out of jsdom.
vi.mock("@/lib/projects/actions", () => ({ saveProjectAction: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

afterEach(() => cleanup());

describe("NewProjectButton (card build 35)", () => {
  it("does not show the form until the button is clicked (AC1)", () => {
    render(<NewProjectButton />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText(/project name/i)).toBeNull();
  });

  it("opens a labelled dialog containing the create form on click (AC1/AC4)", () => {
    render(<NewProjectButton />);
    fireEvent.click(screen.getByRole("button", { name: "New project" }));

    const dialog = screen.getByRole("dialog", { name: "New project" });
    expect(dialog).toBeTruthy();
    expect(screen.getByLabelText(/project name/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /add project/i })).toBeTruthy();
  });

  it("closes the dialog on Cancel without creating anything", async () => {
    render(<NewProjectButton />);
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
