/**
 * Pure presentation helpers for the PROJECT-scoped guided-flow wizard (card 61, ADR-0035). They map
 * the orchestrator's durable OUTER project-run state (coverage ledger + focused file) to a display
 * model — the per-file progress rail and a progress summary — with NO Supabase, NO React, and NO
 * server imports, so they are unit-tested with canned inputs (Humble Object / CLAUDE.md §3). They add
 * no reasoning and no new state: every input is already decided by the tested outer cursor
 * (orchestrator/cursor.ts); this is view logic only (the project analogue of flow/presentation.ts).
 */
import type { ProjectRunState } from "@/lib/orchestrator/cursor";
import type { CoverageStatus } from "@/lib/orchestrator/types";

/** The visual marker a per-file progress node draws. */
export type ProjectFileMarker =
  | "done" // the file's flow finished and its saves are in
  | "skipped" // the user skipped the file
  | "failed" // a step on the file threw; the run is resumable from here
  | "current" // the file currently in focus (being walked)
  | "pending"; // not yet reached

/** One file in the project progress rail. */
export type ProjectFileNode = {
  id: string;
  name: string;
  /** 1-based position in walk order, for the ordered-list semantics. */
  index: number;
  status: CoverageStatus;
  /** True for the single file the user is working on now (drives `aria-current="step"`). */
  focused: boolean;
  marker: ProjectFileMarker;
  /** The short status word under the name ("In focus", "Done", "Skipped", "Failed", "Up next"). */
  caption: string;
};

/** A names map `{ [fileId]: fileName }` so the rail can label each ledger entry. */
export type FileNames = Record<string, string>;

/** The caption + marker for a file that is NOT in focus, from its coverage status alone. */
function settledNode(status: CoverageStatus): {
  marker: ProjectFileMarker;
  caption: string;
} {
  switch (status) {
    case "done":
      return { marker: "done", caption: "Done" };
    case "skipped":
      return { marker: "skipped", caption: "Skipped" };
    case "failed":
      return { marker: "failed", caption: "Failed" };
    case "pending":
    default:
      return { marker: "pending", caption: "Up next" };
  }
}

/**
 * The per-file progress model (card 61, AC2): one node per file in the project's walk order, with at
 * most one `focused` file (the one being walked while the run is `running`/`awaiting_review`) so
 * `aria-current` and screen readers have a single focus point. A focused file reads "In focus"
 * regardless of its underlying `pending` ledger entry; every other file — including the failed file
 * once the run has stopped — reads from its coverage status. A file whose name is unknown falls back
 * to a stable placeholder.
 */
export function projectFileRail(
  project: ProjectRunState,
  names: FileNames
): ProjectFileNode[] {
  // Only a run that is actively advancing has a file "in focus"; a complete run has none, and a
  // failed run shows its failed file as Failed (not In focus), so the error is legible.
  const focusedId =
    project.status === "running" || project.status === "awaiting_review"
      ? project.cursor
      : null;
  return project.files.map((id, i) => {
    const status = project.coverage[id] ?? "pending";
    const focused = id === focusedId;
    const base = {
      id,
      name: names[id] ?? "Untitled file",
      index: i + 1,
      status,
    };
    if (focused) {
      return {
        ...base,
        focused: true,
        marker: "current" as const,
        caption: "In focus",
      };
    }
    const { marker, caption } = settledNode(status);
    return { ...base, focused: false, marker, caption };
  });
}

/** The project run's aggregate progress, for the heading summary. */
export type ProjectProgress = {
  total: number;
  done: number;
  skipped: number;
  failed: number;
  pending: number;
  /** Files that are finished either way (done + skipped). */
  settled: number;
  /** Whether every file is settled (the whole run is complete). */
  complete: boolean;
};

/** Count the coverage ledger into a progress summary (pure). */
export function projectProgress(project: ProjectRunState): ProjectProgress {
  const counts = { done: 0, skipped: 0, failed: 0, pending: 0 };
  for (const id of project.files) {
    const status = project.coverage[id] ?? "pending";
    counts[status] += 1;
  }
  return {
    total: project.files.length,
    ...counts,
    settled: counts.done + counts.skipped,
    complete: project.status === "complete",
  };
}

/**
 * The wizard heading + subheading for a project run. `complete` celebrates the finished walk; `failed`
 * reassures that prior files' saves are safe; otherwise it names which file of how many is in focus.
 */
export function projectHeadingCopy(
  project: ProjectRunState,
  projectName: string,
  names: FileNames
): { heading: string; subheading: string } {
  const progress = projectProgress(project);
  if (project.status === "complete") {
    return {
      heading: `Evidence from ${projectName} is in`,
      subheading: `All ${progress.total} file${progress.total === 1 ? "" : "s"} walked. Here's what to look at next.`,
    };
  }
  const focusedName =
    project.cursor !== null
      ? (names[project.cursor] ?? "this file")
      : "this file";
  if (project.status === "failed") {
    return {
      heading: "A step didn't finish — your saved work is safe",
      subheading: `${focusedName} hit an error. Every file you finished before it is saved; resume when you're ready.`,
    };
  }
  const position =
    project.cursor !== null
      ? project.files.indexOf(project.cursor) + 1
      : progress.total;
  return {
    heading: `Build evidence from ${projectName}`,
    subheading: `File ${position} of ${progress.total}: ${focusedName}. Review and approve each step before anything is saved.`,
  };
}
