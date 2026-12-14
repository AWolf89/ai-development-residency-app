"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { startProjectRunAction } from "@/lib/orchestrator/actions";

type Props = {
  projectId: string;
  /** How many files this project has — the empty-project guard reads this (AC5). */
  fileCount: number;
  /** The newest still-running project run, so the button RESUMES instead of starting a duplicate. */
  existingRunId: string | null;
};

const PRIMARY_SX = {
  bgcolor: "#c2561f",
  "&:hover": { bgcolor: "#a84716" },
} as const;

/**
 * The project-page "Build evidence" primary action (card 61, AC1, ADR-0036: building evidence is an
 * ACTION on a project, not a nav item). It starts — or RESUMES — the project-scoped guided flow over
 * every file in the project. An empty project (no files) is guarded here (AC5): clicking tells the
 * user to add files first and starts NO run, so none is wasted. The run itself is the tested
 * `startProjectRunAction`; this thin boundary only navigates to its stable `?run=<id>` URL.
 */
export default function BuildEvidenceAction({
  projectId,
  fileCount,
  existingRunId,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    setError(null);
    // AC5: a project with no files cannot build evidence — tell the user, start nothing.
    if (fileCount === 0) {
      setMessage("Add a file to this project first, then build evidence.");
      return;
    }
    setMessage(null);
    // Resume an in-progress run rather than starting a duplicate (AC3).
    if (existingRunId) {
      startTransition(() => {
        router.push(`/dashboard/flow?run=${existingRunId}`);
      });
      return;
    }
    startTransition(async () => {
      try {
        const result = await startProjectRunAction({ projectId });
        router.push(`/dashboard/flow?run=${result.runId}`);
      } catch {
        setError("Couldn’t start building evidence. Please try again.");
      }
    });
  }

  const label = existingRunId ? "Resume building evidence" : "Build evidence";

  return (
    <Stack spacing={1} sx={{ alignItems: { sm: "flex-end" } }}>
      <Button
        variant="contained"
        onClick={onClick}
        disabled={pending}
        sx={PRIMARY_SX}
      >
        {pending ? "Opening…" : label}
      </Button>
      {message ? (
        <Typography variant="caption" role="status" color="text.secondary">
          {message}
        </Typography>
      ) : null}
      {error ? (
        <Typography variant="caption" role="alert" color="error">
          {error}
        </Typography>
      ) : null}
    </Stack>
  );
}
