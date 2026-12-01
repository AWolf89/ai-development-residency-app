"use client";

import { useId, useState, useTransition } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import {
  proposeRecordsAction,
  approveProposalAction,
  findProposalDuplicatesAction,
} from "@/lib/file-analysis/proposal/actions";
import {
  DEFAULT_QUESTION_BUDGET,
  effectiveQuestionBudget,
  newQuestions,
} from "@/lib/file-analysis/proposal/machine";
import { contributionLabel } from "@/lib/provenance/types";
import { brand } from "@/theme-tokens";
import type {
  ClarificationDimension,
  FileProposal,
  ProposalQuestion,
  ProposedProject,
  ProposedRecord,
} from "@/lib/file-analysis/proposal/types";
import type { DuplicateCandidate } from "@/lib/dedupe/types";

type Phase = "questions" | "review" | "error";

type Props = {
  fileId: string;
  fileName: string;
  disabled?: boolean;
  onSaved: (summary: {
    fileName: string;
    projectId: string | null;
    records: number;
  }) => void;
  /**
   * An already-computed proposal (from the orchestrator's `advanceRun`), so the dialog can seed its
   * review without running a second `proposeRecordsAction` pass. Optional — existing callers omit
   * it and the dialog fetches its own (MVP 2 Phase 4 flow wizard). Presentation only.
   */
  initialProposal?: FileProposal;
  /** Override the trigger button's text (the flow wizard labels it in context). */
  triggerLabel?: string;
};

/**
 * The "Propose records" affordance for one file (MVP 2 Phase 2). It asks the agent to propose the
 * project and evidence records a file supports, then renders them for the user's HITL decision:
 * the user can edit the project, drop any record, and only an explicit Approve writes anything —
 * mirroring the proposal FSM's HITL guarantee (ADR-0013) at the UI layer. Ambiguous files surface
 * the agent's clarifying questions instead of a guessed project (AC4).
 *
 * Humble Object: no proposal logic lives here — the tested orchestrator does the work server-side;
 * this component only requests a pass and relays the user's decision.
 */
export default function ProposeRecordsDialog({
  fileId,
  fileName,
  disabled,
  onSaved,
  initialProposal,
  triggerLabel,
}: Props) {
  const titleId = useId();

  const [open, setOpen] = useState(false);
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();
  const [phase, setPhase] = useState<Phase>("review");
  const [error, setError] = useState<string | null>(null);

  const [project, setProject] = useState<ProposedProject | null>(null);
  const [includeProject, setIncludeProject] = useState(true);
  const [records, setRecords] = useState<ProposedRecord[]>([]);
  const [included, setIncluded] = useState<Set<number>>(new Set());
  const [dropped, setDropped] = useState(0);
  // GF5 (ADR-0029): near-duplicate candidates per record index, and the user's per-record choice
  // to fold a duplicate into an existing claim (record index → existing record id) instead of
  // creating a new one. Detection is best-effort and never blocks the review.
  const [dupes, setDupes] = useState<DuplicateCandidate[][]>([]);
  const [linkChoices, setLinkChoices] = useState<Map<number, string>>(
    new Map()
  );

  const [questions, setQuestions] = useState<ProposalQuestion[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [asked, setAsked] = useState<{ question: string; answer: string }[]>(
    []
  );
  // GF2 (card #21): bound the clarification loop and never re-ask a dimension. `askedCount` is how
  // many rounds have been shown; `askedDimensions` is the provenance dimensions already asked.
  const [askedCount, setAskedCount] = useState(0);
  const [askedDimensions, setAskedDimensions] = useState<
    ClarificationDimension[]
  >([]);

  const busy = loading || saving;

  /** Kick off best-effort near-duplicate detection for the records under review (GF5). */
  function detectDuplicates(recs: ProposedRecord[]) {
    setDupes([]);
    setLinkChoices(new Map());
    if (recs.length === 0) return;
    void findProposalDuplicatesAction(recs)
      .then(setDupes)
      .catch(() => setDupes([]));
  }

  function applyProposal(res: {
    project: ProposedProject | null;
    records: ProposedRecord[];
    droppedRecords: number;
  }) {
    setProject(res.project);
    setIncludeProject(res.project !== null);
    setRecords(res.records);
    setIncluded(new Set(res.records.map((_, i) => i)));
    setDropped(res.droppedRecords);
    setPhase("review");
    detectDuplicates(res.records);
  }

  /**
   * Decide what one proposal pass leads to (GF2). Mirrors the proposal FSM's `proposing` transition
   * with the same pure helpers: drop questions whose dimension was already asked, tighten the budget
   * to one round for a clear single project, and when nothing new is worth asking (or the budget is
   * spent) draft straight away instead of showing another round. `ctx` carries the rounds asked and
   * the dimensions so far — passed explicitly so a freshly opened dialog is not read from stale state.
   */
  function handlePass(
    res: FileProposal,
    ctx: { askedCount: number; askedDimensions: ClarificationDimension[] }
  ) {
    if (res.questions.length > 0) {
      const toAsk = newQuestions(res.questions, ctx.askedDimensions);
      const budget = effectiveQuestionBudget(
        DEFAULT_QUESTION_BUDGET,
        res.projectClear
      );
      if (toAsk.length > 0 && ctx.askedCount < budget) {
        // Keep the partial proposal so "Draft now" can proceed with what we have.
        setProject(res.project);
        setRecords(res.records);
        setDropped(res.droppedRecords);
        setQuestions(toAsk);
        setAnswers(toAsk.map(() => ""));
        setAskedCount(ctx.askedCount + 1);
        setAskedDimensions(() => {
          const next = [...ctx.askedDimensions];
          for (const q of toAsk) {
            if (q.dimension !== undefined && !next.includes(q.dimension)) {
              next.push(q.dimension);
            }
          }
          return next;
        });
        setPhase("questions");
        return;
      }
    }
    applyProposal(res);
  }

  function runPass(
    priorAnswers?: { question: string; answer: string }[],
    ctx?: { askedCount: number; askedDimensions: ClarificationDimension[] }
  ) {
    startLoading(async () => {
      const res = await proposeRecordsAction(fileId, priorAnswers);
      if (!res.ok) {
        setError(res.error);
        setPhase("error");
        return;
      }
      setError(null);
      handlePass(res, ctx ?? { askedCount, askedDimensions });
    });
  }

  function openAndPropose() {
    setError(null);
    setProject(null);
    setRecords([]);
    setIncluded(new Set());
    setDropped(0);
    setDupes([]);
    setLinkChoices(new Map());
    setQuestions([]);
    setAnswers([]);
    setAsked([]);
    setAskedCount(0);
    setAskedDimensions([]);
    setPhase("review");
    setOpen(true);
    const base = {
      askedCount: 0,
      askedDimensions: [] as ClarificationDimension[],
    };
    // Seed from the orchestrator's already-computed proposal when the flow wizard supplies it, so
    // the propose entry point runs once, not twice. Same budget/de-dup decision as a fresh pass.
    if (initialProposal) {
      handlePass(initialProposal, base);
      return;
    }
    runPass(undefined, base);
  }

  function close() {
    if (busy) return;
    setOpen(false);
  }

  function submitAnswers() {
    const pairs = [
      ...asked,
      ...questions.map((q, i) => ({ question: q.text, answer: answers[i] })),
    ];
    setAsked(pairs);
    runPass(pairs);
  }

  /** "Draft now" (GF2, AC2): stop asking and draft from what we have — no further model call. */
  function draftNow() {
    applyProposal({ project, records, droppedRecords: dropped });
  }

  function toggleRecord(index: number) {
    setIncluded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  /** Fold this record into an existing claim (link) or create it anew (GF5). */
  function toggleLink(index: number, recordId: string) {
    setLinkChoices((prev) => {
      const next = new Map(prev);
      if (next.get(index) === recordId) next.delete(index);
      else next.set(index, recordId);
      return next;
    });
  }

  function approve() {
    const chosenProject =
      includeProject && project
        ? { ...project, name: project.name.trim() }
        : null;
    // Split the included records: those folded into an existing claim become links (the file's
    // passage is attached to that record, no new fragment); the rest are created as new records.
    const chosenRecords: ProposedRecord[] = [];
    const links: { existingRecordId: string; location: string }[] = [];
    records.forEach((record, i) => {
      if (!included.has(i)) return;
      const linkTo = linkChoices.get(i);
      if (linkTo)
        links.push({ existingRecordId: linkTo, location: record.location });
      else chosenRecords.push(record);
    });
    setError(null);
    startSaving(async () => {
      const res = await approveProposalAction({
        fileId,
        project: chosenProject,
        records: chosenRecords,
        links,
      });
      if (!res.ok) {
        setError(res.error);
        setPhase("error");
        return;
      }
      setOpen(false);
      onSaved({
        fileName,
        projectId: res.result.projectId,
        records: res.result.recordIds.length,
      });
    });
  }

  const nothingSelected = (!includeProject || !project) && included.size === 0;

  return (
    <>
      <Button
        size="small"
        onClick={openAndPropose}
        disabled={disabled}
        aria-label={`Propose records from ${fileName}`}
      >
        {triggerLabel ?? "Propose records"}
      </Button>

      <Dialog
        open={open}
        onClose={close}
        aria-labelledby={titleId}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle id={titleId}>
          Propose records from “{fileName}”
        </DialogTitle>
        <DialogContent dividers>
          {error ? (
            <Alert severity="error" role="alert" sx={{ mb: 2 }}>
              {error}
            </Alert>
          ) : null}

          {loading ? (
            <Stack
              direction="row"
              spacing={1.5}
              sx={{ py: 2, alignItems: "center" }}
            >
              <CircularProgress size={20} aria-hidden="true" />
              <Typography role="status">
                Reading this file and drafting a proposal…
              </Typography>
            </Stack>
          ) : saving ? (
            <Stack
              direction="row"
              spacing={1.5}
              sx={{ py: 2, alignItems: "center" }}
            >
              <CircularProgress size={20} aria-hidden="true" />
              <Typography role="status">
                Saving the project and records…
              </Typography>
            </Stack>
          ) : phase === "questions" ? (
            <Stack spacing={2}>
              <Typography variant="body2" color="text.secondary">
                This file isn’t clear enough to propose a project confidently. A
                few answers would help — or choose “Draft now” to go straight to
                a draft with what was found.
              </Typography>
              {questions.map((q, i) => (
                <Stack key={i} spacing={0.75}>
                  <Typography
                    id={`${titleId}-q${i}`}
                    variant="body2"
                    sx={{ fontWeight: 600 }}
                  >
                    {q.text}
                  </Typography>
                  <TextField
                    value={answers[i]}
                    onChange={(e) =>
                      setAnswers((prev) =>
                        prev.map((a, j) => (j === i ? e.target.value : a))
                      )
                    }
                    placeholder="Your answer"
                    slotProps={{
                      htmlInput: { "aria-labelledby": `${titleId}-q${i}` },
                    }}
                    fullWidth
                    multiline
                    minRows={1}
                  />
                </Stack>
              ))}
            </Stack>
          ) : phase === "review" ? (
            <Stack spacing={2}>
              <Typography variant="body2" color="text.secondary">
                Nothing is saved until you approve. Edit the project, drop any
                record, then approve.
              </Typography>

              {/* Project */}
              {project ? (
                <Box component="fieldset" sx={{ border: 0, m: 0, p: 0 }}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={includeProject}
                        onChange={(e) => setIncludeProject(e.target.checked)}
                      />
                    }
                    label={
                      <Typography component="legend" variant="subtitle2">
                        Proposed project
                      </Typography>
                    }
                  />
                  <Stack
                    spacing={1.5}
                    sx={{ pl: 4, opacity: includeProject ? 1 : 0.5 }}
                  >
                    <TextField
                      label="Project name"
                      value={project.name}
                      onChange={(e) =>
                        setProject((p) =>
                          p ? { ...p, name: e.target.value } : p
                        )
                      }
                      disabled={!includeProject}
                      fullWidth
                      size="small"
                    />
                    <TextField
                      label="Organisation (optional)"
                      value={project.organisation ?? ""}
                      onChange={(e) =>
                        setProject((p) =>
                          p ? { ...p, organisation: e.target.value || null } : p
                        )
                      }
                      disabled={!includeProject}
                      fullWidth
                      size="small"
                    />
                  </Stack>
                </Box>
              ) : (
                <Alert severity="info" role="status">
                  No single project was clear from this file, so the records
                  below will be saved without one. You can assign a project
                  later.
                </Alert>
              )}

              <Divider />

              {/* Records */}
              {records.length === 0 ? (
                <Typography variant="body2">
                  No grounded evidence records were found in this file. Nothing
                  will be saved.
                </Typography>
              ) : (
                <Box component="fieldset" sx={{ border: 0, m: 0, p: 0 }}>
                  <Typography
                    component="legend"
                    variant="subtitle2"
                    sx={{ mb: 1 }}
                  >
                    Proposed evidence records — uncheck any that don’t fit.
                  </Typography>
                  <Stack spacing={1}>
                    {records.map((record, i) => {
                      const match = dupes[i]?.[0];
                      return (
                        <Box key={i}>
                          <FormControlLabel
                            sx={{ alignItems: "flex-start" }}
                            control={
                              <Checkbox
                                checked={included.has(i)}
                                onChange={() => toggleRecord(i)}
                              />
                            }
                            label={
                              <Box sx={{ py: 0.5 }}>
                                <Typography
                                  variant="body2"
                                  sx={{ fontWeight: 600 }}
                                >
                                  {record.title}{" "}
                                  <Typography
                                    component="span"
                                    variant="caption"
                                    color="text.secondary"
                                  >
                                    · {contributionLabel(record.contribution)} ·{" "}
                                    {record.confidence} confidence
                                    {record.source === "self_reported"
                                      ? " · self-reported"
                                      : ""}
                                  </Typography>
                                </Typography>
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                >
                                  {record.decision} → {record.outcome}
                                </Typography>
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ display: "block", fontStyle: "italic" }}
                                >
                                  Cited: {record.location}
                                </Typography>
                              </Box>
                            }
                          />
                          {match ? (
                            <Box sx={{ pl: 4 }}>
                              <Typography
                                variant="caption"
                                sx={{
                                  color: brand.accentText,
                                  display: "block",
                                }}
                              >
                                Similar to your existing claim “
                                {match.title || "a saved record"}”.
                              </Typography>
                              <FormControlLabel
                                sx={{ ml: 0 }}
                                control={
                                  <Checkbox
                                    size="small"
                                    checked={
                                      linkChoices.get(i) === match.recordId
                                    }
                                    onChange={() =>
                                      toggleLink(i, match.recordId)
                                    }
                                    disabled={!included.has(i)}
                                  />
                                }
                                label={
                                  <Typography variant="caption">
                                    Add this evidence to that claim instead of
                                    creating a new record
                                  </Typography>
                                }
                              />
                            </Box>
                          ) : null}
                        </Box>
                      );
                    })}
                  </Stack>
                </Box>
              )}

              {dropped > 0 ? (
                <Typography variant="caption" color="text.secondary">
                  {dropped} suggested record{dropped === 1 ? "" : "s"} had no
                  citation and {dropped === 1 ? "was" : "were"} left out.
                </Typography>
              ) : null}
            </Stack>
          ) : null}
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2 }}>
          {busy ? (
            <Button disabled>Working…</Button>
          ) : phase === "questions" ? (
            <>
              <Button onClick={draftNow}>Draft now</Button>
              <Button
                variant="contained"
                onClick={submitAnswers}
                disabled={answers.every((a) => a.trim() === "")}
              >
                Continue
              </Button>
            </>
          ) : phase === "review" ? (
            <>
              <Button onClick={close}>Reject</Button>
              <Button
                variant="contained"
                onClick={approve}
                disabled={nothingSelected}
              >
                Approve &amp; save
              </Button>
            </>
          ) : (
            <>
              <Button onClick={close}>Close</Button>
              <Button variant="contained" onClick={() => runPass(asked)}>
                Try again
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}
