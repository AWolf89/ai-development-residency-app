// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import EditNameDialog from "./EditNameDialog";

// The Server Action is a boundary; mock it so the dialog is tested in isolation.
vi.mock("@/lib/profile/actions", () => ({ updateDisplayName: vi.fn() }));
// next/navigation's router is unavailable in jsdom; stub the refresh it calls on success.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => cleanup());

describe("EditNameDialog (build order 40)", () => {
  it("renders nothing until opened", () => {
    render(
      <EditNameDialog open={false} onClose={() => {}} currentName="Alex" />
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("pre-fills the field with the current name and posts to the update action", () => {
    render(<EditNameDialog open onClose={() => {}} currentName="Alex" />);

    const dialog = screen.getByRole("dialog", { name: "Edit your name" });
    expect(dialog).toBeTruthy();

    const input = screen.getByLabelText(/Your name/) as HTMLInputElement;
    expect(input.value).toBe("Alex");
    expect(input.required).toBe(true);

    const save = screen.getByRole("button", { name: "Save" });
    expect(save.getAttribute("type")).toBe("submit");
    // The submit control lives inside a form carrying the Server Action.
    expect(save.closest("form")).not.toBeNull();
  });
});
