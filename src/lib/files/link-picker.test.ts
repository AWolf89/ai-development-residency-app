import { describe, it, expect } from "vitest";
import { partitionLinkableFiles, linkableFiles } from "./link-picker";
import type { FileRow } from "./mappers";

/** Minimal FileRow factory — only the fields the selector reads matter. */
function file(id: string, name: string, projectId: string | null): FileRow {
  return {
    id,
    file_name: name,
    mime_type: "application/pdf",
    size_bytes: 1024,
    created_at: "2026-12-01T00:00:00.000Z",
    storage_path: `u/${id}.pdf`,
    caption: null,
    project_id: projectId,
  };
}

const THIS_PROJECT = "proj-this";
const OTHER_PROJECT = "proj-other";
const NAMES = { [THIS_PROJECT]: "This Project", [OTHER_PROJECT]: "Peer Pods" };

describe("partitionLinkableFiles", () => {
  it("splits files into unassigned, in-this-project, and in-other-project", () => {
    const files = [
      file("f1", "Unassigned A", null),
      file("f2", "Already here", THIS_PROJECT),
      file("f3", "In another", OTHER_PROJECT),
      file("f4", "Unassigned B", null),
    ];

    const result = partitionLinkableFiles(files, THIS_PROJECT, NAMES);

    expect(result.unassigned.map((f) => f.id)).toEqual(["f1", "f4"]);
    expect(result.inThisProject.map((f) => f.id)).toEqual(["f2"]);
    expect(result.inOtherProject.map((f) => f.id)).toEqual(["f3"]);
  });

  it("labels a file in another project with that project's name", () => {
    const result = partitionLinkableFiles(
      [file("f3", "In another", OTHER_PROJECT)],
      THIS_PROJECT,
      NAMES
    );
    expect(result.inOtherProject[0].currentProjectName).toBe("Peer Pods");
  });

  it("falls back to 'another project' when the id has no known name", () => {
    const result = partitionLinkableFiles(
      [file("f3", "Orphan link", "proj-unknown")],
      THIS_PROJECT,
      NAMES
    );
    expect(result.inOtherProject[0].currentProjectName).toBe("another project");
  });

  it("gives unassigned and in-this-project files a null current project", () => {
    const result = partitionLinkableFiles(
      [file("f1", "Unassigned", null), file("f2", "Here", THIS_PROJECT)],
      THIS_PROJECT,
      NAMES
    );
    expect(result.unassigned[0].currentProjectName).toBeNull();
    expect(result.inThisProject[0].currentProjectName).toBeNull();
  });

  it("preserves input order within each bucket", () => {
    const files = [
      file("f3", "newest", null),
      file("f2", "middle", null),
      file("f1", "oldest", null),
    ];
    const result = partitionLinkableFiles(files, THIS_PROJECT, NAMES);
    expect(result.unassigned.map((f) => f.id)).toEqual(["f3", "f2", "f1"]);
  });

  it("returns empty buckets for no files", () => {
    const result = partitionLinkableFiles([], THIS_PROJECT, NAMES);
    expect(result).toEqual({
      unassigned: [],
      inThisProject: [],
      inOtherProject: [],
    });
  });
});

describe("linkableFiles", () => {
  it("offers unassigned files first, then reassignable ones, never files already here", () => {
    const files = [
      file("f2", "Already here", THIS_PROJECT),
      file("f3", "In another", OTHER_PROJECT),
      file("f1", "Unassigned", null),
    ];

    const offered = linkableFiles(files, THIS_PROJECT, NAMES);

    expect(offered.map((f) => f.id)).toEqual(["f1", "f3"]);
  });

  it("offers nothing when every file is already in this project", () => {
    const files = [
      file("f1", "A", THIS_PROJECT),
      file("f2", "B", THIS_PROJECT),
    ];
    expect(linkableFiles(files, THIS_PROJECT, NAMES)).toEqual([]);
  });
});
