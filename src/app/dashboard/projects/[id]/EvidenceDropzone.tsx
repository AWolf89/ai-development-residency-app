"use client";

import { useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { brand } from "@/theme-tokens";
import {
  planBatchUpload,
  summarizeBatchResults,
  type UploadOutcome,
} from "@/lib/files/batch";

/** Outcome of uploading one file: ok, or a human-readable reason. */
export type UploadResult = { ok: true } | { ok: false; error: string };

/**
 * Upload one file into a project. Injected (not imported) so this component carries no
 * Server-Action or Supabase import and stays unit-testable; the project page supplies
 * the real `uploadEvidenceFile`.
 */
export type UploadOneFile = (
  file: File,
  projectId: string
) => Promise<UploadResult>;

type EvidenceDropzoneProps = {
  projectId: string;
  uploadFile: UploadOneFile;
  /** Called after a batch in which at least one file uploaded, so the page can refresh. */
  onUploaded?: () => void;
};

const ACCEPT = [
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".txt",
  ".md",
  ".csv",
  ".docx",
  ".pptx",
  ".ppt",
].join(",");

/**
 * Multi-file drag-and-drop / browse upload for a project's Evidence section (card 39,
 * ADR-0034). A thin affordance over the per-file upload: it partitions the batch with
 * the pure `planBatchUpload`, uploads each accepted file through the injected
 * `uploadFile`, and folds the results with `summarizeBatchResults`. One unsupported or
 * failing file never blocks the rest. Analysis is left to the existing Analyze flow
 * (card 37), which skips files already analysed — so a batch is never double-analysed.
 */
export default function EvidenceDropzone({
  projectId,
  uploadFile,
  onUploaded,
}: EvidenceDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [summary, setSummary] = useState<ReturnType<
    typeof summarizeBatchResults
  > | null>(null);

  async function handleFiles(files: File[]): Promise<void> {
    const plan = planBatchUpload(files);
    if (plan.accepted.length === 0 && plan.rejected.length === 0) {
      return; // nothing chosen
    }

    setBusy(true);
    setSummary(null);
    try {
      const outcomes: UploadOutcome[] = [];
      for (const entry of plan.accepted) {
        const result = await uploadFile(entry.file, projectId);
        outcomes.push(
          result.ok
            ? { fileName: entry.fileName, ok: true }
            : { fileName: entry.fileName, ok: false, error: result.error }
        );
      }
      // Files rejected at the gate (unsupported, too large) count as failures too, so
      // the user sees why they did not upload.
      for (const rejected of plan.rejected) {
        outcomes.push({
          fileName: rejected.fileName,
          ok: false,
          error: rejected.error,
        });
      }

      const folded = summarizeBatchResults(outcomes);
      setSummary(folded);
      if (folded.succeeded > 0) {
        onUploaded?.();
      }
    } finally {
      setBusy(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  return (
    <Stack spacing={1.5}>
      <Box
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void handleFiles(Array.from(e.dataTransfer.files));
        }}
        sx={{
          border: `1px dashed ${dragOver ? brand.accent : brand.hairline}`,
          borderRadius: 1,
          p: 2.5,
          textAlign: "center",
          bgcolor: dragOver ? brand.tag.orange.bg : "transparent",
        }}
      >
        <Typography variant="body2" color="text.secondary">
          Drag &amp; drop files here, or browse
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Upload several at once · PDF, DOCX, PNG, JPG
        </Typography>
        <Box sx={{ mt: 1.5 }}>
          <Button variant="text" component="label" disabled={busy}>
            {busy ? "Uploading…" : "+ Add files"}
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              aria-label="Add files"
              onChange={(e) =>
                void handleFiles(Array.from(e.target.files ?? []))
              }
            />
          </Button>
        </Box>
      </Box>

      {summary ? (
        <Alert
          severity={summary.failed > 0 ? "warning" : "success"}
          role="status"
        >
          {summary.message}
          {summary.failures.length > 0 ? (
            <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
              {summary.failures.map((f, i) => (
                <li key={`${f.fileName}-${i}`}>
                  {f.fileName}: {f.error}
                </li>
              ))}
            </Box>
          ) : null}
        </Alert>
      ) : null}
    </Stack>
  );
}
