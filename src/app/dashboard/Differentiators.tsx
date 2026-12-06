"use client";

import { useReducer, useState, useTransition } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import {
  reduce,
  initDifferentiatorsState,
} from "@/lib/differentiators/machine";
import {
  generateDifferentiatorsAction,
  acceptDifferentiatorAction,
  rejectDifferentiatorAction,
} from "@/lib/differentiators/actions";
import type {
  Differentiator,
  DifferentiatorSuggestion,
  EvidenceRef,
} from "@/lib/differentiators/types";

const HEADING_SX = {
  textTransform: "uppercase",
  letterSpacing: 0.8,
  fontSize: 12,
  fontWeight: 700,
} as const;

/** The claims behind a differentiator, each a link to its record (AC1). */
function EvidenceLinks({ evidence }: { evidence: EvidenceRef[] }) {
  return (
    <Typography variant="caption" color="text.secondary">
      Backed by:{" "}
      {evidence.map((ref, i) => (
        <span key={ref.claimId}>
          {i > 0 ? ", " : ""}
          <Link href={`/dashboard/decision-records/${ref.claimId}`}>
            {ref.title}
          </Link>
        </span>
      ))}
    </Typography>
  );
}

/**
 * Differentiators (Foundation, build order 48): a curated, evidence-cited cluster of the user's
 * distinctive strengths. Generated from the user's own evidence, then curated one at a time —
 * accept (persist), edit-then-accept, or reject (which sticks, AC4) — the thin boundary over the
 * pure HITL reducer (machine.ts). The three server actions are split so a persist never shares a
 * step with generation (R1 §3.4). With thin evidence, generation returns an explanatory empty
 * state and never invents differentiators (AC3).
 */
export default function Differentiators({
  initialAccepted,
  initialRejected,
  hasEvidence,
}: {
  initialAccepted: Differentiator[];
  initialRejected: string[];
  hasEvidence: boolean;
}) {
  const [state, dispatch] = useReducer(
    reduce,
    initDifferentiatorsState({
      accepted: initialAccepted,
      rejected: initialRejected,
    })
  );
  const [pending, startTransition] = useTransition();
  const [curatingId, setCuratingId] = useState<string | null>(null);
  const [curateError, setCurateError] = useState<string | null>(null);

  function runGenerate() {
    setCurateError(null);
    dispatch({ type: "generate" });
    startTransition(async () => {
      const res = await generateDifferentiatorsAction();
      if (res.ok) {
        dispatch({ type: "generated", suggestions: res.suggestions });
      } else {
        dispatch({ type: "generate_failed", message: res.error });
      }
    });
  }

  function runAccept(suggestion: DifferentiatorSuggestion) {
    setCurateError(null);
    setCuratingId(suggestion.id);
    startTransition(async () => {
      const res = await acceptDifferentiatorAction({
        text: suggestion.text,
        evidence: suggestion.evidence,
      });
      if (res.ok) {
        dispatch({ type: "accepted", id: suggestion.id });
      } else {
        setCurateError(res.error);
      }
      setCuratingId(null);
    });
  }

  function runReject(suggestion: DifferentiatorSuggestion) {
    setCurateError(null);
    setCuratingId(suggestion.id);
    startTransition(async () => {
      const res = await rejectDifferentiatorAction(suggestion.text);
      if (res.ok) {
        dispatch({ type: "rejected", id: suggestion.id });
      } else {
        setCurateError(res.error);
      }
      setCuratingId(null);
    });
  }

  const accepted = state.accepted;

  return (
    <Stack spacing={1}>
      <Typography component="h3" sx={HEADING_SX}>
        Differentiators
      </Typography>

      {/* Accepted differentiators, shown as tags with their evidence (AC1). */}
      {accepted.length > 0 ? (
        <Stack
          component="ul"
          spacing={1}
          sx={{ listStyle: "none", m: 0, p: 0 }}
        >
          {accepted.map((d) => (
            <Box component="li" key={d.text}>
              <Chip label={d.text} color="primary" variant="outlined" />
              <Box sx={{ mt: 0.25 }}>
                <EvidenceLinks evidence={d.evidence} />
              </Box>
            </Box>
          ))}
        </Stack>
      ) : null}

      {curateError ? <Alert severity="error">{curateError}</Alert> : null}

      {/* ── Working state ─────────────────────────────────────────────────── */}
      {state.phase === "generating" ? (
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <CircularProgress size={18} />
          <Typography variant="body2" color="text.secondary" role="status">
            Looking for what sets you apart…
          </Typography>
        </Stack>
      ) : null}

      {/* ── Review: accept / edit / reject each suggestion ────────────────── */}
      {state.phase === "reviewing" ? (
        state.suggestions.length === 0 ? (
          <Stack spacing={1}>
            <Typography variant="body2" color="text.secondary">
              Nothing new to suggest right now — your evidence doesn&apos;t
              point to new differentiators yet.
            </Typography>
            <Box>
              <Button
                variant="text"
                onClick={() => dispatch({ type: "dismiss" })}
              >
                Done
              </Button>
            </Box>
          </Stack>
        ) : (
          <Stack spacing={1.5}>
            <Typography variant="body2" color="text.secondary">
              Accept, edit, or reject each — nothing is saved until you accept.
            </Typography>
            <Stack
              component="ul"
              spacing={1.5}
              sx={{ listStyle: "none", m: 0, p: 0 }}
            >
              {state.suggestions.map((s) => {
                const busy = pending && curatingId === s.id;
                return (
                  <Box
                    component="li"
                    key={s.id}
                    sx={{ borderLeft: 2, borderColor: "divider", pl: 1.5 }}
                  >
                    <Stack spacing={0.75}>
                      <TextField
                        label="Differentiator"
                        value={s.text}
                        onChange={(e) =>
                          dispatch({
                            type: "edit",
                            id: s.id,
                            text: e.target.value,
                          })
                        }
                        size="small"
                        fullWidth
                      />
                      <EvidenceLinks evidence={s.evidence} />
                      <Stack direction="row" spacing={1}>
                        <Button
                          variant="contained"
                          size="small"
                          onClick={() => runAccept(s)}
                          disabled={busy || s.text.trim() === ""}
                        >
                          Accept
                        </Button>
                        <Button
                          variant="text"
                          size="small"
                          onClick={() => runReject(s)}
                          disabled={busy}
                        >
                          Reject
                        </Button>
                      </Stack>
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
            <Box>
              <Button
                variant="text"
                onClick={() => dispatch({ type: "dismiss" })}
                disabled={pending}
              >
                Done
              </Button>
            </Box>
          </Stack>
        )
      ) : null}

      {/* ── Resting: error message, or the suggest/placeholder affordances ─── */}
      {state.phase === "idle" || state.phase === "error" ? (
        <Stack spacing={1}>
          {state.phase === "error" ? (
            <Alert severity="info">{state.message}</Alert>
          ) : null}

          {hasEvidence ? (
            <>
              {accepted.length === 0 && state.phase !== "error" ? (
                <Typography variant="body2" color="text.secondary">
                  Surface what sets you apart — inferred from your evidence and
                  curated by you.
                </Typography>
              ) : null}
              <Box>
                <Button
                  variant={accepted.length > 0 ? "text" : "contained"}
                  onClick={runGenerate}
                  disabled={pending}
                >
                  {accepted.length > 0
                    ? "Suggest more"
                    : "Suggest differentiators"}
                </Button>
              </Box>
            </>
          ) : accepted.length === 0 ? (
            // No evidence and nothing accepted: a placeholder, never invented differentiators (AC3).
            <Typography variant="body2" color="text.secondary">
              Your differentiators are inferred from your evidence.{" "}
              <Link href="/dashboard/decision-records/new">Add a record</Link>{" "}
              to surface them.
            </Typography>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  );
}
