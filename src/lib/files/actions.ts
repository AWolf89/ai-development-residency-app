"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { recordUploadedFile } from "./record";
import { createSupabaseFileRepository } from "./repository";
import { indexUploadedFileEvidence } from "./index-upload";
import { indexEvidenceForCurrentUser } from "@/lib/rag/evidence-index";
import {
  setFileCaption,
  setFileProject,
  linkFilesToProject,
  attachRecordToFile,
  detachRecordFromFile,
} from "./hub";
import { createSupabaseFileHubRepository } from "./hub-repository";
import { removeFileFromBrief } from "@/lib/brief/repository";

/** Result shape returned to the client after an upload or delete. */
export type FileActionState = {
  error?: string;
  notice?: string;
  /** The new file's id, returned on a successful upload so the client can assign it. */
  id?: string;
};

export type RecordUploadInput = {
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};

/**
 * Thin Server Action: resolves the signed-in user and delegates to the tested
 * `recordUploadedFile` orchestration. The bytes were already uploaded to Storage
 * by the browser; this only records (and re-validates) the metadata row.
 */
export async function recordUploadAction(
  input: RecordUploadInput
): Promise<FileActionState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const repo = createSupabaseFileRepository(supabase);
  const result = await recordUploadedFile(repo, {
    userId: user.id,
    storagePath: input.storagePath,
    fileName: input.fileName,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
  });

  if (!result.ok) {
    return { error: result.error };
  }

  // Make the file searchable evidence: extract its text and index it (EIA/Gap Check).
  // Best-effort — the file is already saved, so an indexing failure must not surface as
  // an upload error; it just means this file won't match in the Gap Check until re-indexed.
  try {
    await indexUploadedFileEvidence(
      {
        fileId: result.id,
        storagePath: input.storagePath,
        fileName: input.fileName,
        mimeType: input.mimeType,
      },
      {
        download: (path) => repo.downloadObject(path),
        index: indexEvidenceForCurrentUser,
      }
    );
  } catch (err) {
    console.error("evidence indexing failed for uploaded file", err);
  }

  revalidatePath("/dashboard/files");
  return { notice: "Uploaded.", id: result.id };
}

/**
 * Thin Server Action: delete one of the signed-in user's files (object + row).
 * Reached only from the UI's explicit confirm step.
 */
export async function deleteFileAction(
  fileId: string
): Promise<FileActionState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const repo = createSupabaseFileRepository(supabase);

  // card 37.4 (ADR-0039): tombstone this file's project-brief entries BEFORE the row is deleted,
  // while `source_file_id` still identifies them (the FK is ON DELETE SET NULL, so after the delete
  // they could no longer be scoped). This supersedes them (append-only — kept, not destroyed) and
  // regenerates the summary so the deleted file's facts leave the readable brief. Best-effort: a
  // brief hiccup must never block the delete.
  const { data: fileRow } = await supabase
    .from("files")
    .select("project_id")
    .eq("id", fileId)
    .maybeSingle();
  const projectId = (fileRow?.project_id as string | null) ?? null;
  try {
    await removeFileFromBrief(fileId, projectId);
  } catch (err) {
    console.error("brief tombstone on file delete failed (non-fatal)", err);
  }

  try {
    await repo.deleteFile({ id: fileId });
  } catch {
    return { error: "Could not delete that file. Please try again." };
  }

  revalidatePath("/dashboard/files");
  return { notice: "Deleted." };
}

/** Resolve the signed-in user and a file-hub repository, or redirect to login. */
async function hubRepoForUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }
  return { user, repo: createSupabaseFileHubRepository(supabase) };
}

/** Thin Server Action (file hub): set or clear a file's one-line caption. */
export async function setFileCaptionAction(
  fileId: string,
  caption: string
): Promise<FileActionState> {
  const { repo } = await hubRepoForUser();
  const result = await setFileCaption(repo, { fileId, caption });
  if (!result.ok) {
    return { error: result.error };
  }
  revalidatePath(`/dashboard/files/${fileId}`);
  return { notice: "Saved." };
}

/** Thin Server Action (file hub): assign the file to a project (or clear it). */
export async function setFileProjectAction(
  fileId: string,
  projectId: string | null
): Promise<FileActionState> {
  const { repo } = await hubRepoForUser();
  try {
    await setFileProject(repo, { fileId, projectId });
  } catch {
    return { error: "Could not update the project. Please try again." };
  }
  revalidatePath(`/dashboard/files/${fileId}`);
  return { notice: "Saved." };
}

/**
 * Thin Server Action (project view, card 34): link one or more of the owner's
 * existing files to a project. Reuses the RLS-guarded `setFileProject` per file,
 * so a file id that isn't the caller's is rejected by the database (AC4). An empty
 * selection is a deliberate no-op — confirming the picker with nothing checked
 * changes nothing and is not an error. Linking a file that already belongs to
 * another project overwrites its `project_id` (the reassign path).
 */
export async function linkFilesToProjectAction(
  projectId: string,
  fileIds: string[]
): Promise<FileActionState> {
  if (fileIds.length === 0) {
    return { notice: "No files selected." };
  }
  const { repo } = await hubRepoForUser();
  try {
    await linkFilesToProject(repo, { projectId, fileIds });
  } catch {
    return { error: "Could not link those files. Please try again." };
  }
  revalidatePath(`/dashboard/projects/${projectId}`);
  return {
    notice: `Linked ${fileIds.length} file${fileIds.length === 1 ? "" : "s"}.`,
  };
}

/**
 * Thin Server Action (project view, card 34): remove a file from a project by
 * clearing its `project_id`. The file row and its bytes are untouched (AC3) — it
 * simply leaves the project's Evidence. `projectId` is used only to revalidate
 * the originating project page.
 */
export async function unlinkFileFromProjectAction(
  projectId: string,
  fileId: string
): Promise<FileActionState> {
  const { repo } = await hubRepoForUser();
  try {
    await setFileProject(repo, { fileId, projectId: null });
  } catch {
    return { error: "Could not unlink that file. Please try again." };
  }
  // card 37.4 (ADR-0039): the file no longer belongs to this project, so drop its contribution from
  // the project's brief (tombstone + regenerate). Best-effort — unlinking must not fail on a brief
  // hiccup, and the freshness fingerprint is the backstop if this is skipped.
  try {
    await removeFileFromBrief(fileId, projectId);
  } catch (err) {
    console.error("brief tombstone on unlink failed (non-fatal)", err);
  }
  revalidatePath(`/dashboard/projects/${projectId}`);
  return { notice: "Unlinked." };
}

/** Thin Server Action (file hub): attach a decision record this file supports. */
export async function attachRecordToFileAction(
  fileId: string,
  decisionRecordId: string
): Promise<FileActionState> {
  const { user, repo } = await hubRepoForUser();
  try {
    await attachRecordToFile(repo, {
      userId: user.id,
      fileId,
      decisionRecordId,
    });
  } catch {
    return { error: "Could not link that record. Please try again." };
  }
  revalidatePath(`/dashboard/files/${fileId}`);
  return { notice: "Linked." };
}

/** Thin Server Action (file hub): remove a file↔record link by id. */
export async function detachRecordFromFileAction(
  fileId: string,
  linkId: string
): Promise<FileActionState> {
  const { repo } = await hubRepoForUser();
  try {
    await detachRecordFromFile(repo, { linkId });
  } catch {
    return { error: "Could not unlink that record. Please try again." };
  }
  revalidatePath(`/dashboard/files/${fileId}`);
  return { notice: "Unlinked." };
}
