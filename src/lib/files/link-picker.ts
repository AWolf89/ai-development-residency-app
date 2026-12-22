/**
 * Pure selector for the project Evidence section's "Link existing files" picker
 * (card 34). Given the signed-in user's files and the project being viewed, it
 * decides which files can be linked, which are already here, and which would be
 * reassigned away from another project.
 *
 * Humble Object (R3 §3): the "what is linkable / reassignable" decision is logic,
 * so it lives here as a pure function and is unit-tested with canned `FileRow[]`,
 * leaving the dialog component free of branching. No Supabase, no network.
 */
import type { FileRow } from "./mappers";

export type LinkableFile = {
  id: string;
  name: string;
  /**
   * `null` when the file is unassigned; otherwise the name of the project it is
   * currently in, so reassigning it is a conscious choice in the UI. Falls back
   * to "another project" if the id has no known name.
   */
  currentProjectName: string | null;
};

export type LinkablePartition = {
  /** Files in no project — the primary things to link. */
  unassigned: LinkableFile[];
  /** Files already assigned to the project being viewed (not offered to link). */
  inThisProject: LinkableFile[];
  /** Files in a different project — offered, but flagged so reassign is deliberate. */
  inOtherProject: LinkableFile[];
};

/**
 * Split the user's files relative to `projectId`. Input order is preserved
 * (callers pass newest-first), so the picker lists recent files first.
 *
 * @param files              the signed-in user's files (already RLS-scoped)
 * @param projectId          the project whose Evidence section is open
 * @param projectNamesById   id → name for the user's projects, for the
 *                           "currently in X" label on reassignable files
 */
export function partitionLinkableFiles(
  files: FileRow[],
  projectId: string,
  projectNamesById: Record<string, string>
): LinkablePartition {
  const partition: LinkablePartition = {
    unassigned: [],
    inThisProject: [],
    inOtherProject: [],
  };

  for (const file of files) {
    const base = { id: file.id, name: file.file_name };

    if (file.project_id === null) {
      partition.unassigned.push({ ...base, currentProjectName: null });
    } else if (file.project_id === projectId) {
      partition.inThisProject.push({ ...base, currentProjectName: null });
    } else {
      partition.inOtherProject.push({
        ...base,
        currentProjectName:
          projectNamesById[file.project_id] ?? "another project",
      });
    }
  }

  return partition;
}

/**
 * The files the picker should offer for linking to this project: everything not
 * already in it (unassigned first, then the reassignable ones). A convenience
 * over {@link partitionLinkableFiles} for the common "what can I pick?" question.
 */
export function linkableFiles(
  files: FileRow[],
  projectId: string,
  projectNamesById: Record<string, string>
): LinkableFile[] {
  const { unassigned, inOtherProject } = partitionLinkableFiles(
    files,
    projectId,
    projectNamesById
  );
  return [...unassigned, ...inOtherProject];
}
