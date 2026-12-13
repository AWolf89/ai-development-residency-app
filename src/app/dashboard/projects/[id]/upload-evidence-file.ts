import { createClient } from "@/lib/supabase/client";
import { recordUploadAction, setFileProjectAction } from "@/lib/files/actions";
import {
  buildStoragePath,
  inferMimeType,
  validateFileUpload,
} from "@/lib/files/validation";
import type { UploadResult } from "./EvidenceDropzone";

const BUCKET = "user-files";

/**
 * Upload one file into a project, composing the existing per-file entry points (card
 * 39, ADR-0034): validate → upload bytes to Storage → `recordUploadAction` (which
 * re-validates server-side and returns the new id) → `setFileProjectAction` to assign
 * it. No new per-file pipeline — this is the glue the multi-file dropzone loops over.
 * Each step's logic is already tested; this stays thin.
 */
export async function uploadEvidenceFile(
  userId: string,
  file: File,
  projectId: string
): Promise<UploadResult> {
  const mimeType = inferMimeType(file.name, file.type);
  const check = validateFileUpload({
    fileName: file.name,
    mimeType,
    sizeBytes: file.size,
  });
  if (!check.ok) {
    return { ok: false, error: check.error };
  }

  const supabase = createClient();
  const storagePath = buildStoragePath(userId, file.name, crypto.randomUUID());
  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, file, { contentType: mimeType, upsert: false });
  if (uploadError) {
    return { ok: false, error: "Upload failed. Please try again." };
  }

  const recorded = await recordUploadAction({
    storagePath,
    fileName: file.name,
    mimeType,
    sizeBytes: file.size,
  });
  if (recorded.error || !recorded.id) {
    return { ok: false, error: recorded.error ?? "Could not save that file." };
  }

  const assigned = await setFileProjectAction(recorded.id, projectId);
  if (assigned.error) {
    return { ok: false, error: assigned.error };
  }

  return { ok: true };
}
