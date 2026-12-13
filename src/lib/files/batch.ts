/**
 * Pure batch planning for multi-file upload (card 39, ADR-0034).
 *
 * Humble Object: this decides *what* happens to a dropped set of files — which are
 * accepted and which are rejected — with no network, no DOM, and no Supabase, so the
 * tricky rules (unsupported type rejected without blocking siblings, order preserved,
 * empty list is a no-op) are unit-testable with canned inputs. The thin dropzone
 * component loops the result and calls the existing per-file upload; it owns no logic
 * of its own. Validation itself is delegated to the already-tested `validateFileUpload`
 * — this module never re-implements the allow-list or the size/name caps.
 */

import { inferMimeType, validateFileUpload } from "./validation";

/**
 * The fields of a picked file this module needs. A browser `File` is structurally
 * compatible (it has `name`, `type`, and `size`), so the component can pass real
 * `File` objects straight in without adapting them.
 */
export type PickedFile = {
  name: string;
  type: string;
  size: number;
};

/**
 * A file that passed the gate: the normalised metadata plus the original source item
 * (`file`), so the caller can upload the very object it handed in. Generic over the
 * source type so a browser `File` carries through unchanged.
 */
export type AcceptedFile<T extends PickedFile = PickedFile> = {
  file: T;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};

/** A file that failed the gate, with the single human-readable reason. */
export type RejectedFile = {
  fileName: string;
  error: string;
};

/** The partition of a dropped/selected batch, each side in the original order. */
export type BatchPlan<T extends PickedFile = PickedFile> = {
  accepted: AcceptedFile<T>[];
  rejected: RejectedFile[];
};

/**
 * Split a picked batch into accepted and rejected, preserving the original order in
 * each list. Each file is validated exactly as a single upload would be (mime inferred
 * from name + reported type, then `validateFileUpload`). No deduplication and no
 * reordering — duplicate names are each kept. Each accepted entry keeps a reference to
 * the source item so the caller can upload it directly.
 */
export function planBatchUpload<T extends PickedFile>(
  files: readonly T[]
): BatchPlan<T> {
  const accepted: AcceptedFile<T>[] = [];
  const rejected: RejectedFile[] = [];

  for (const file of files) {
    const mimeType = inferMimeType(file.name, file.type);
    const result = validateFileUpload({
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
    });

    if (result.ok) {
      accepted.push({
        file,
        fileName: result.value.fileName,
        mimeType: result.value.mimeType,
        sizeBytes: result.value.sizeBytes,
      });
    } else {
      rejected.push({ fileName: file.name, error: result.error });
    }
  }

  return { accepted, rejected };
}

/** The outcome of one file's upload attempt, as the component collects them. */
export type UploadOutcome =
  | { fileName: string; ok: true }
  | { fileName: string; ok: false; error: string };

/** A folded summary of a batch's upload outcomes, ready to show the user. */
export type BatchSummary = {
  total: number;
  succeeded: number;
  failed: number;
  failures: { fileName: string; error: string }[];
  message: string;
};

function plural(n: number): string {
  return n === 1 ? "" : "s";
}

/**
 * Fold the per-file upload outcomes into one summary: counts, the surviving failure
 * messages, and a single human line. A partial failure is surfaced, never swallowed.
 */
export function summarizeBatchResults(
  results: readonly UploadOutcome[]
): BatchSummary {
  const total = results.length;
  const failures = results
    .filter((r): r is Extract<UploadOutcome, { ok: false }> => !r.ok)
    .map((r) => ({ fileName: r.fileName, error: r.error }));
  const failed = failures.length;
  const succeeded = total - failed;

  let message: string;
  if (total === 0) {
    message = "No files to upload.";
  } else if (failed === 0) {
    message = `${succeeded} file${plural(succeeded)} uploaded.`;
  } else if (succeeded === 0) {
    message = `No files uploaded — all ${total} failed.`;
  } else {
    message = `${succeeded} of ${total} file${plural(total)} uploaded; ${failed} failed.`;
  }

  return { total, succeeded, failed, failures, message };
}
