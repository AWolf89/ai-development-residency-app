import { describe, it, expect } from "vitest";
import {
  createProjectRun,
  reduceProject,
  type ProjectRunState,
} from "@/lib/orchestrator/cursor";
import {
  projectFileRail,
  projectHeadingCopy,
  projectProgress,
  type FileNames,
} from "./project-presentation";

/**
 * Pure view-logic tests for the PROJECT-scoped guided-flow wizard (card 61, ADR-0035). They drive the
 * REAL outer cursor (orchestrator/cursor.ts) to build states — so the fixtures can never drift from
 * the backend — and assert the per-file rail + progress summary + heading the UI derives. No IO, no
 * React. These pin the AC2 per-file progress model and the AC4 skip / AC3-adjacent failed presentation.
 */

const NAMES: FileNames = {
  f1: "Resume.pdf",
  f2: "Slides.pptx",
  f3: "Notes.md",
};

/** A fresh three-file project run (f1 in focus, f2/f3 pending). */
function run(): ProjectRunState {
  return createProjectRun(["f1", "f2", "f3"]);
}

describe("projectFileRail", () => {
  it("lists every file in walk order with 1-based indexes", () => {
    const nodes = projectFileRail(run(), NAMES);
    expect(nodes.map((n) => n.id)).toEqual(["f1", "f2", "f3"]);
    expect(nodes.map((n) => n.index)).toEqual([1, 2, 3]);
    expect(nodes.map((n) => n.name)).toEqual([
      "Resume.pdf",
      "Slides.pptx",
      "Notes.md",
    ]);
  });

  it("marks exactly the focused file 'In focus' and the rest 'Up next'", () => {
    const nodes = projectFileRail(run(), NAMES);
    const focused = nodes.filter((n) => n.focused);
    expect(focused).toHaveLength(1);
    expect(focused[0].id).toBe("f1");
    expect(focused[0].marker).toBe("current");
    expect(focused[0].caption).toBe("In focus");
    expect(nodes[1].caption).toBe("Up next");
    expect(nodes[1].marker).toBe("pending");
  });

  it("captions a skipped file 'Skipped' and advances focus to the next", () => {
    const nodes = projectFileRail(
      reduceProject(run(), { type: "file_skipped" }),
      NAMES
    );
    expect(nodes[0]).toMatchObject({
      id: "f1",
      marker: "skipped",
      caption: "Skipped",
      focused: false,
    });
    expect(nodes[1]).toMatchObject({ id: "f2", focused: true });
  });

  it("captions a done file 'Done'", () => {
    const nodes = projectFileRail(
      reduceProject(run(), { type: "file_done" }),
      NAMES
    );
    expect(nodes[0]).toMatchObject({ marker: "done", caption: "Done" });
  });

  it("shows a FAILED file as 'Failed', not 'In focus'", () => {
    const failed = reduceProject(run(), { type: "file_failed" });
    const nodes = projectFileRail(failed, NAMES);
    // No node is "in focus" while the run is paused on an error.
    expect(nodes.some((n) => n.focused)).toBe(false);
    expect(nodes[0]).toMatchObject({ marker: "failed", caption: "Failed" });
  });

  it("focuses nothing once the run is complete", () => {
    const done = createProjectRun(["f1"]);
    const complete = reduceProject(done, { type: "file_done" });
    const nodes = projectFileRail(complete, NAMES);
    expect(complete.status).toBe("complete");
    expect(nodes.some((n) => n.focused)).toBe(false);
    expect(nodes[0].caption).toBe("Done");
  });

  it("falls back to a placeholder when a file's name is unknown", () => {
    const nodes = projectFileRail(run(), {});
    expect(nodes[0].name).toBe("Untitled file");
  });
});

describe("projectProgress", () => {
  it("counts the ledger and reports completion", () => {
    const fresh = projectProgress(run());
    expect(fresh).toMatchObject({
      total: 3,
      done: 0,
      skipped: 0,
      failed: 0,
      pending: 3,
      settled: 0,
      complete: false,
    });

    const afterSkip = projectProgress(
      reduceProject(run(), { type: "file_skipped" })
    );
    expect(afterSkip).toMatchObject({ skipped: 1, pending: 2, settled: 1 });
  });

  it("is complete when every file is settled", () => {
    const one = createProjectRun(["f1"]);
    const progress = projectProgress(reduceProject(one, { type: "file_done" }));
    expect(progress).toMatchObject({ total: 1, done: 1, complete: true });
  });
});

describe("projectHeadingCopy", () => {
  it("names which file of how many is in focus while running", () => {
    const { heading, subheading } = projectHeadingCopy(run(), "Launch", NAMES);
    expect(heading).toContain("Launch");
    expect(subheading).toContain("File 1 of 3");
    expect(subheading).toContain("Resume.pdf");
  });

  it("reassures that prior files are safe when a file failed", () => {
    const failed = reduceProject(run(), { type: "file_failed" });
    const { heading, subheading } = projectHeadingCopy(failed, "Launch", NAMES);
    expect(heading).toMatch(/didn.t finish|safe/i);
    expect(subheading).toContain("Resume.pdf");
  });

  it("celebrates the finished walk when complete", () => {
    const one = createProjectRun(["f1"]);
    const complete = reduceProject(one, { type: "file_done" });
    const { heading, subheading } = projectHeadingCopy(
      complete,
      "Launch",
      NAMES
    );
    expect(heading).toContain("Launch");
    expect(subheading).toMatch(/1 file walked/i);
  });
});
