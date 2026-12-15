// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import BuildEvidenceAction from "./BuildEvidenceAction";

/**
 * Card 61 (AC1/AC5/AC3): the project-page "Build evidence" action. It starts a project-scoped run
 * when the project has files, RESUMES an in-progress run instead of duplicating it, and — crucially —
 * guards the empty project: clicking with zero files tells the user to add files and starts NO run.
 * The router and the Server Action are mocked so jsdom never pulls the server/supabase chain.
 */

const push = vi.fn();
const startProjectRunAction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock("@/lib/orchestrator/actions", () => ({
  startProjectRunAction: (...args: unknown[]) => startProjectRunAction(...args),
}));

beforeEach(() => {
  push.mockReset();
  startProjectRunAction.mockReset();
});
afterEach(() => cleanup());

describe("BuildEvidenceAction (card 61)", () => {
  it("renders a primary 'Build evidence' button when the project has files (AC1)", () => {
    render(
      <BuildEvidenceAction projectId="p1" fileCount={2} existingRunId={null} />
    );
    expect(
      screen.getByRole("button", { name: /build evidence/i })
    ).toBeTruthy();
  });

  it("starts a project run and navigates to its run URL (AC1)", async () => {
    startProjectRunAction.mockResolvedValue({ runId: "run-9" });
    render(
      <BuildEvidenceAction projectId="p1" fileCount={2} existingRunId={null} />
    );

    fireEvent.click(screen.getByRole("button", { name: /build evidence/i }));

    await waitFor(() =>
      expect(startProjectRunAction).toHaveBeenCalledWith({ projectId: "p1" })
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/dashboard/flow?run=run-9")
    );
  });

  it("tells the user to add files first and starts NO run for an empty project (AC5)", async () => {
    render(
      <BuildEvidenceAction projectId="p1" fileCount={0} existingRunId={null} />
    );

    fireEvent.click(screen.getByRole("button", { name: /build evidence/i }));

    expect(
      await screen.findByText(/add a file to this project first/i)
    ).toBeTruthy();
    expect(startProjectRunAction).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("RESUMES an existing run instead of starting a duplicate (AC3)", async () => {
    render(
      <BuildEvidenceAction
        projectId="p1"
        fileCount={2}
        existingRunId="run-existing"
      />
    );

    expect(
      screen.getByRole("button", { name: /resume building evidence/i })
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /resume building evidence/i })
    );

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/dashboard/flow?run=run-existing")
    );
    expect(startProjectRunAction).not.toHaveBeenCalled();
  });
});
