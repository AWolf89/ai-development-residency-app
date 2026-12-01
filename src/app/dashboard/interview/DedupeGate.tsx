"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import { useFormStatus } from "react-dom";
import { linkToExistingAction, acceptAction, editAction } from "./actions";

type Candidate = { recordId: string; title: string };

function Actions({ candidates }: { candidates: Candidate[] }) {
  const { pending } = useFormStatus();
  return (
    <Stack spacing={1.5}>
      {candidates.map((c) => (
        <Button
          key={c.recordId}
          type="submit"
          name="record_id"
          value={c.recordId}
          formAction={linkToExistingAction}
          variant="contained"
          disabled={pending}
        >
          {pending ? "Working…" : `Add to “${c.title || "this claim"}”`}
        </Button>
      ))}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
        <Button
          type="submit"
          formAction={acceptAction}
          variant="outlined"
          disabled={pending}
        >
          Save as a new record
        </Button>
        <Button
          type="submit"
          formAction={editAction}
          variant="text"
          disabled={pending}
        >
          Fix it
        </Button>
      </Stack>
    </Stack>
  );
}

/**
 * The dedupe decision gate (GF5, ADR-0029). It suggests — never auto-merges. "Add to …" links the
 * answer to an existing claim (no new fragment) via `linkToExistingAction`; "Save as a new record"
 * is the normal accept; "Fix it" re-opens the answer. The link write never shares a step with this
 * prompt: each button is an explicit user decision routed through the FSM.
 */
export default function DedupeGate({
  sessionId,
  candidates,
}: {
  sessionId: string;
  candidates: Candidate[];
}) {
  return (
    <Box component="form">
      <input type="hidden" name="session_id" value={sessionId} />
      <Actions candidates={candidates} />
    </Box>
  );
}
