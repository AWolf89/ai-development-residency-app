"use client";

import { useReducer, useTransition } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { reduce, initSummaryState } from "@/lib/career-summary/machine";
import {
  generateCareerSummaryAction,
  saveCareerSummaryAction,
} from "@/lib/career-summary/actions";

/**
 * The Career Summary region (Foundation, build order 46): generate → edit / accept / regenerate,
 * saved only on accept. The thin boundary over the pure HITL reducer (machine.ts): it dispatches
 * events, and the two server actions it calls are split so a side effect never shares a step with
 * generation (R1 §3.4). With no evidence and nothing saved it shows a placeholder and never a
 * fabricated bio (AC3). Regenerating or cancelling leaves the saved summary intact (AC5); a
 * generation failure shows a controlled "try again" with nothing saved (AC4).
 */
export default function CareerSummary({
  initialSummary,
  hasEvidence,
}: {
  initialSummary: string | null;
  hasEvidence: boolean;
}) {
  const [state, dispatch] = useReducer(
    reduce,
    initSummaryState(initialSummary)
  );
  const [pending, startTransition] = useTransition();

  function runGenerate() {
    dispatch({ type: "generate" });
    startTransition(async () => {
      const res = await generateCareerSummaryAction();
      if (res.ok) {
        dispatch({ type: "generated", draft: res.summary });
      } else {
        dispatch({ type: "generate_failed", message: res.error });
      }
    });
  }

  function runSave(draft: string) {
    dispatch({ type: "accept" });
    startTransition(async () => {
      const res = await saveCareerSummaryAction(draft);
      if (res.ok) {
        dispatch({ type: "saved", summary: draft });
      } else {
        dispatch({ type: "save_failed", message: res.error });
      }
    });
  }

  // ── Draft under review: editable text + accept / regenerate / cancel ──────────────────────
  if (state.phase === "draft") {
    return (
      <Stack spacing={1.5}>
        {state.error ? <Alert severity="error">{state.error}</Alert> : null}
        <TextField
          label="Career summary draft"
          value={state.draft}
          onChange={(e) => dispatch({ type: "edit", draft: e.target.value })}
          multiline
          minRows={3}
          fullWidth
        />
        <Typography variant="caption" color="text.secondary">
          Nothing is saved until you accept. Edit freely, or regenerate for a
          fresh draft.
        </Typography>
        <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap" }}>
          <Button
            variant="contained"
            onClick={() => runSave(state.draft)}
            disabled={pending || state.draft.trim() === ""}
          >
            Accept &amp; save
          </Button>
          <Button variant="outlined" onClick={runGenerate} disabled={pending}>
            Regenerate
          </Button>
          <Button
            variant="text"
            onClick={() => dispatch({ type: "cancel" })}
            disabled={pending}
          >
            Cancel
          </Button>
        </Stack>
      </Stack>
    );
  }

  // ── Working states ────────────────────────────────────────────────────────────────────────
  if (state.phase === "generating" || state.phase === "saving") {
    return (
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
        <CircularProgress size={18} />
        <Typography variant="body2" color="text.secondary" role="status">
          {state.phase === "generating"
            ? "Generating your summary from your evidence…"
            : "Saving your summary…"}
        </Typography>
      </Stack>
    );
  }

  // ── Resting states: error, or idle (saved / placeholder) ───────────────────────────────────
  // Both remaining phases (idle, error) carry `saved` — the previously accepted summary, shown so
  // a generation failure never hides what the user already had (AC5).
  const saved = state.saved;

  return (
    <Stack spacing={1.5}>
      {state.phase === "error" ? (
        <Alert severity="error">{state.message}</Alert>
      ) : null}

      {saved !== null ? (
        <>
          <Typography variant="body1">{saved}</Typography>
          <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap" }}>
            <Button
              variant="outlined"
              onClick={() => dispatch({ type: "edit_saved" })}
            >
              Edit
            </Button>
            {hasEvidence ? (
              <Button variant="text" onClick={runGenerate}>
                Regenerate
              </Button>
            ) : null}
          </Stack>
        </>
      ) : hasEvidence ? (
        <>
          <Typography variant="body1" color="text.secondary">
            Generate a short professional summary from your evidence. You can
            edit it, and nothing saves until you accept.
          </Typography>
          <Box>
            <Button variant="contained" onClick={runGenerate}>
              Generate summary
            </Button>
          </Box>
        </>
      ) : (
        // AC3 — no evidence and nothing saved: a placeholder, never a fabricated bio.
        <>
          <Typography variant="body1" color="text.secondary">
            Your summary is written from your own evidence. Add your first
            record — from an interview, an uploaded artifact, or your own
            recollection — and you can generate it here.
          </Typography>
          <Box>
            <Button href="/dashboard/decision-records/new" variant="contained">
              Add your first record
            </Button>
          </Box>
        </>
      )}
    </Stack>
  );
}
