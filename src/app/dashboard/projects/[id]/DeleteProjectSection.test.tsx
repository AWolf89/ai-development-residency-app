// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { deleteProjectAction } from "@/lib/projects/actions";
import DeleteProjectSection from "./DeleteProjectSection";

/**
 * Card 40 (PR-T4): the destructive delete control lives on the Edit route, behind an
 * explicit confirm. The server/Supabase chain is kept out of jsdom by mocking the
 * Server Action and the router, exactly as NewProjectButton.test.tsx does.
 */
const { push, refresh } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("@/lib/projects/actions", () => ({ deleteProjectAction: vi.fn() }));

const deleteMock = vi.mocked(deleteProjectAction);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DeleteProjectSection (card 40, PR-T4)", () => {
  it("shows a Delete project control but no confirm dialog until clicked", () => {
    render(<DeleteProjectSection projectId="p1" />);
    expect(
      screen.getByRole("button", { name: /delete project/i })
    ).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens a confirm dialog on click", () => {
    render(<DeleteProjectSection projectId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: /delete project/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("cancels without calling the delete action (HITL, critical)", async () => {
    render(<DeleteProjectSection projectId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: /delete project/i }));
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(deleteMock).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("deletes through the action then redirects to the projects list (critical)", async () => {
    deleteMock.mockResolvedValue({ ok: true });
    render(<DeleteProjectSection projectId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: /delete project/i }));
    // the dialog's confirm button is the second "Delete" (the destructive one)
    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));

    await waitFor(() => expect(deleteMock).toHaveBeenCalledTimes(1));
    expect(deleteMock).toHaveBeenCalledWith("p1");
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/dashboard/projects")
    );
  });

  it("surfaces an error and does not redirect when the action fails", async () => {
    deleteMock.mockResolvedValue({
      ok: false,
      error: "Could not delete that project.",
    });
    render(<DeleteProjectSection projectId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: /delete project/i }));
    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toMatch(/could not delete/i)
    );
    expect(push).not.toHaveBeenCalled();
  });
});
