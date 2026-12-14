"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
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
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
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
import { newRequestId } from "@/lib/idempotency/request-id";
import { findMatchingProjectId } from "@/lib/projects/match";
import type { ProjectOption } from "@/components/ProjectPicker";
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

// Sentinel values for the project selector (card 33). A real project id is anything else.
const CREATE_NEW = "__new__";
const NO_PROJECT = "__none__";

type Props = {
  fileId: string;
  fileName: string;
  /**
   * The user's existing projects, so a proposed project can be attached to one of them instead of
   * always creating a new row (card 33 — stop duplicate projects). Optional; when omitted the
   * selector offers only "Create new" / "No project" (e.g. the flow wizard that doesn't pass it).
   */
  projects?: ProjectOption[];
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
  /**
   * Render the trigger as something other than the default button — e.g. a `⋯` menu item on a file
   * (card 56, the single-step override). `activate` opens the dialog and runs the pass, exactly as
   * the default button does, so the HITL gate is unchanged. Omitted → the default Button renders.
   */
  trigger?: (activate: () => void) => ReactNode;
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
  projects = [],
  disabled,
  onSaved,
  initialProposal,
  triggerLabel,
  trigger,
}: Props) {
  const titleId = useId();
  const projectSelectId = useId();

  const [open, setOpen] = useState(false);
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();
  const [phase, setPhase] = useState<Phase>("review");
  const [error, setError] = useState<string | null>(null);

  // One idempotency id per proposal session (set in openAndPropose). The dialog can
  // be reopened on the same mount, so the id is refreshed per open, not per mount —
  // a legitimate second approval gets its own id, while a retry within one open
  // reuses it (PenTest F-04).
  const [requestId, setRequestId] = useState("");

  const [project, setProject] = useState<ProposedProject | null>(null);
  // The project selector's value (card 33): a real project id (attach to existing), CREATE_NEW
  // (create the proposed project), or NO_PROJECT (save records without one).
  const [projectChoice, setProjectChoice] = useState<string>(CREATE_NEW);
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
    // card 33: default the selector to an existing project whose name matches the proposal, so the
    // same project is reused instead of a near-duplicate being typed. Otherwise offer to create the
    // proposed project (if one was found) or save without a project.
    const matchedId = res.project
      ? findMatchingProjectId(res.project.name, projects)
      : null;
    setProjectChoice(matchedId ?? (res.project ? CREATE_NEW : NO_PROJECT));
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
    setRequestId(newRequestId());
    setProject(null);
    setProjectChoice(CREATE_NEW);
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
    // card 33: the selector decides where the records attach. A real id attaches to that existing
    // project (never creating one); CREATE_NEW persists the proposed project (the server still
    // reuses a same-named one); NO_PROJECT saves the records with no project.
    const attachToExisting =
      projectChoice !== CREATE_NEW && projectChoice !== NO_PROJECT;
    const chosenProject =
      projectChoice === CREATE_NEW && project
        ? { ...project, name: project.name.trim() }
        : null;
    const existingProjectId = attachToExisting ? projectChoice : null;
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
        existingProjectId,
        records: chosenRecords,
        links,
        requestId,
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

  // Something is saved when a record is kept or a NEW project is created. Attaching to an existing
  // project with no records saves nothing (the server guards this too), so Approve stays disabled.
  const creatingNewProject = projectChoice === CREATE_NEW && project !== null;
  const nothingSelected = included.size === 0 && !creatingNewProject;

  return (
    <>
      {trigger ? (
        trigger(openAndPropose)
      ) : (
        <Button
          size="small"
          onClick={openAndPropose}
          disabled={disabled}
          aria-label={`Propose records from ${fileName}`}
        >
          {triggerLabel ?? "Propose records"}
        </Button>
      )}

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

              {/* Project (card 33): attach to an existing project, create the proposed one, or none. */}
              {project || projects.length > 0 ? (
                <Stack spacing={1.5}>
                  <Typography variant="subtitle2">Project</Typography>
                  {project ? (
                    <Typography variant="caption" color="text.secondary">
                      This file looks like it belongs to{" "}
                      <strong>{project.name}</strong>. Attach the records to one
                      of your existing projects to avoid a duplicate, or create
                      it new.
                    </Typography>
                  ) : null}
                  <FormControl fullWidth size="small">
                    <InputLabel id={projectSelectId}>Project</InputLabel>
                    <Select
                      labelId={projectSelectId}
                      label="Project"
                      value={projectChoice}
                      onChange={(e) => setProjectChoice(e.target.value)}
                    >
                      {projects.map((p) => (
                        <MenuItem key={p.id} value={p.id}>
                          {p.name}
                        </MenuItem>
                      ))}
                      {project ? (
                        <MenuItem value={CREATE_NEW}>
                          Create new project
                        </MenuItem>
                      ) : null}
                      <MenuItem value={NO_PROJECT}>No project</MenuItem>
                    </Select>
                  </FormControl>

                  {creatingNewProject && project ? (
                    <Stack spacing={1.5}>
                      <TextField
                        label="Project name"
                        value={project.name}
                        onChange={(e) =>
                          setProject((p) =>
                            p ? { ...p, name: e.target.value } : p
                          )
                        }
                        fullWidth
                        size="small"
                      />
                      <TextField
                        label="Organisation (optional)"
                        value={project.organisation ?? ""}
                        onChange={(e) =>
                          setProject((p) =>
                            p
                              ? { ...p, organisation: e.target.value || null }
                              : p
                          )
                        }
                        fullWidth
                        size="small"
                      />
                    </Stack>
                  ) : projectChoice === NO_PROJECT ? (
                    <Typography variant="caption" color="text.secondary">
                      The records below will be saved without a project. You can
                      assign one later.
                    </Typography>
                  ) : (
                    <Typography variant="caption" color="text.secondary">
                      The records below will be added to this project. Its
                      details won’t be changed.
                    </Typography>
                  )}
                </Stack>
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
