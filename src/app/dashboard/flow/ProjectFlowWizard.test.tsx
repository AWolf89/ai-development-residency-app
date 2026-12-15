// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
  within,
} from "@testing-library/react";
import { createRun } from "@/lib/orchestrator/machine";
import { createProjectRun, reduceProject } from "@/lib/orchestrator/cursor";
import type { FlowRunMeta } from "@/lib/flow/queries";
import type { ProjectMap } from "@/lib/flow/project-map";
import ProjectFlowWizard from "./ProjectFlowWizard";

/**
 * Card 61 (AC2/AC3/AC4): the project wizard shows per-file progress, resumes mid-project at the right
 * file, and lets the user skip a whole file. The per-step body and the Investigation Queue view are
 * stubbed (their own chains are tested elsewhere); the orchestrator Server Actions are mocked so the
 * test drives the wizard's own composition — the rail, focus, and skip — without a server or DB.
 */

const skipFileAction = vi.fn();
const getRunFocusAction = vi.fn();
const getProjectMapAction = vi.fn();

vi.mock("@/lib/orchestrator/actions", () => ({
  advanceRunAction: vi.fn(),
  completeStepAction: vi.fn(),
  getProjectMapAction: (...args: unknown[]) => getProjectMapAction(...args),
  getRunFocusAction: (...args: unknown[]) => getRunFocusAction(...args),
  resumeRunAction: vi.fn(),
  skipFileAction: (...args: unknown[]) => skipFileAction(...args),
  skipStepAction: vi.fn(),
}));
// The focused file's per-step panels and the terminal map are covered by their own tests; stub them so
// this test owns the project-level composition only.
vi.mock("./FlowStepBody", () => ({
  default: () => <div data-testid="step-body" />,
}));
vi.mock("./ProjectMapPanel", () => ({
  default: () => <div data-testid="project-map" />,
}));

const NAMES = { f1: "Resume.pdf", f2: "Slides.pptx" };
const focus = (fileId: string, fileName: string): FlowRunMeta => ({
  fileId,
  fileName,
  interviewComplete: false,
  reviewRecordId: null,
});

function renderWizard(
  project: ReturnType<typeof createProjectRun>,
  initialFocus: FlowRunMeta | null,
  initialMap: ProjectMap | null = null
) {
  return render(
    <ProjectFlowWizard
      runId="run-1"
      projectId="p1"
      projectName="Launch"
      fileNames={NAMES}
      initialState={createRun()}
      initialProject={project}
      initialProposal={null}
      initialMap={initialMap}
      initialFocus={initialFocus}
      projects={[]}
    />
  );
}

beforeEach(() => {
  skipFileAction.mockReset();
  getRunFocusAction.mockReset();
  getProjectMapAction.mockReset();
});
afterEach(() => cleanup());

describe("ProjectFlowWizard (card 61)", () => {
  it("shows per-file progress and the focused file in the heading (AC2)", () => {
    renderWizard(createProjectRun(["f1", "f2"]), focus("f1", "Resume.pdf"));

    // Both files appear in the progress list, in order, each announcing its status to a screen reader.
    const list = screen.getByRole("list", { name: /files in this project/i });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Resume.pdf: In focus")).toBeTruthy();
    expect(within(items[1]).getByText("Slides.pptx: Up next")).toBeTruthy();

    // The first file is the one aria-current="step".
    expect(items[0].getAttribute("aria-current")).toBe("step");
    expect(items[1].getAttribute("aria-current")).toBeNull();

    // The heading names which file of how many is in focus, and the step body renders for it.
    expect(screen.getByText(/File 1 of 2/i)).toBeTruthy();
    expect(screen.getByTestId("step-body")).toBeTruthy();
  });

  it("resumes mid-project at the next unfinished file (AC3)", () => {
    // f1 already done; f2 is in focus — the shape a reopened run rehydrates to.
    const resumed = reduceProject(createProjectRun(["f1", "f2"]), {
      type: "file_done",
    });
    renderWizard(resumed, focus("f2", "Slides.pptx"));

    const items = within(
      screen.getByRole("list", { name: /files in this project/i })
    ).getAllByRole("listitem");
    expect(within(items[0]).getByText("Resume.pdf: Done")).toBeTruthy();
    expect(within(items[1]).getByText("Slides.pptx: In focus")).toBeTruthy();
    expect(items[1].getAttribute("aria-current")).toBe("step");
    expect(screen.getByText(/File 2 of 2/i)).toBeTruthy();
  });

  it("skips the whole focused file and advances to the next (AC4)", async () => {
    // After the skip, the backend returns f1 skipped and f2 in focus.
    const afterSkip = reduceProject(createProjectRun(["f1", "f2"]), {
      type: "file_skipped",
    });
    skipFileAction.mockResolvedValue({
      state: createRun(),
      project: afterSkip,
      proposal: null,
      queue: null,
    });
    getRunFocusAction.mockResolvedValue(focus("f2", "Slides.pptx"));

    renderWizard(createProjectRun(["f1", "f2"]), focus("f1", "Resume.pdf"));

    fireEvent.click(
      screen.getByRole("button", { name: /skip this whole file/i })
    );

    await waitFor(() =>
      expect(skipFileAction).toHaveBeenCalledWith({ runId: "run-1" })
    );

    // The rail now marks f1 skipped and focuses f2.
    await waitFor(() => {
      const items = within(
        screen.getByRole("list", { name: /files in this project/i })
      ).getAllByRole("listitem");
      expect(within(items[0]).getByText("Resume.pdf: Skipped")).toBeTruthy();
      expect(items[1].getAttribute("aria-current")).toBe("step");
    });
  });

  it("renders the terminal project map once the run is complete (card 62, AC1)", () => {
    // A fully-walked project rehydrates to the complete outer state; the map is supplied up front.
    const done = reduceProject(createProjectRun(["f1"]), { type: "file_done" });
    const map: ProjectMap = { gap: null, queue: [] };
    renderWizard(done, null, map);

    expect(screen.getByTestId("project-map")).toBeTruthy();
    // No per-file step body once the project is complete.
    expect(screen.queryByTestId("step-body")).toBeNull();
  });
});
