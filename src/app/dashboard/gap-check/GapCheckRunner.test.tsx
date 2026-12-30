// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import GapCheckRunner from "./GapCheckRunner";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

const classifyRequirementForRole = vi.fn();
vi.mock("./actions", () => ({
  // The batch fallback action is only referenced as a form `action`; a noop is fine.
  runGapCheck: vi.fn(),
  classifyRequirementForRole: (args: unknown) =>
    classifyRequirementForRole(args),
}));

beforeEach(() => {
  refresh.mockReset();
  classifyRequirementForRole.mockReset();
  classifyRequirementForRole.mockResolvedValue("classified");
});

afterEach(() => cleanup());

describe("GapCheckRunner (card F4 — per-requirement progress)", () => {
  it("labels the button for a first run vs a re-run", () => {
    const { rerender } = render(
      <GapCheckRunner
        roleId="role-1"
        requirementIds={["r1"]}
        hasAssessments={false}
      />
    );
    expect(screen.getByRole("button", { name: "Run gap check" })).toBeTruthy();

    rerender(
      <GapCheckRunner roleId="role-1" requirementIds={["r1"]} hasAssessments />
    );
    expect(
      screen.getByRole("button", { name: "Re-run gap check" })
    ).toBeTruthy();
  });

  it("classifies each requirement in turn and advances an N-of-M counter (BDD)", async () => {
    render(
      <GapCheckRunner
        roleId="role-1"
        requirementIds={["r1", "r2", "r3"]}
        hasAssessments={false}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Run gap check" }));

    // One classify call per requirement, each scoped to this role.
    await waitFor(() =>
      expect(classifyRequirementForRole).toHaveBeenCalledTimes(3)
    );
    expect(classifyRequirementForRole).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ roleId: "role-1", requirementId: "r1" })
    );
    expect(classifyRequirementForRole).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ roleId: "role-1", requirementId: "r3" })
    );

    // Progress reaches "3 of 3" and the live region announces completion.
    await waitFor(() =>
      expect(screen.getByText("3 of 3 checked")).toBeTruthy()
    );
    const status = screen.getByRole("status");
    expect(status.textContent).toBe(
      "Gap check complete. 3 of 3 requirements checked."
    );

    // The table is refreshed so persisted rows show up.
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps going and still completes when one requirement throws", async () => {
    classifyRequirementForRole
      .mockResolvedValueOnce("classified")
      .mockRejectedValueOnce(new Error("model blip"))
      .mockResolvedValueOnce("classified");

    render(
      <GapCheckRunner
        roleId="role-1"
        requirementIds={["r1", "r2", "r3"]}
        hasAssessments={false}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Run gap check" }));

    await waitFor(() =>
      expect(screen.getByText("3 of 3 checked")).toBeTruthy()
    );
    expect(classifyRequirementForRole).toHaveBeenCalledTimes(3);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("shows a determinate progress bar once a run finishes", async () => {
    render(
      <GapCheckRunner
        roleId="role-1"
        requirementIds={["r1", "r2"]}
        hasAssessments={false}
      />
    );
    expect(screen.queryByRole("progressbar")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Run gap check" }));

    await waitFor(() => {
      const bar = screen.getByRole("progressbar");
      expect(bar.getAttribute("aria-valuenow")).toBe("100");
    });
  });
});
