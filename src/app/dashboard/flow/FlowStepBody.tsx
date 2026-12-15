"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { StepProposal } from "@/lib/orchestrator/orchestrator";
import type { OrchestrationState, StepKey } from "@/lib/orchestrator/types";
import type { FileReconciliation } from "@/lib/file-analysis/reconciliation/orchestrator";
import type { FileAnalysisResult } from "@/lib/file-analysis/orchestrator";
import type { FileProposal } from "@/lib/file-analysis/proposal/types";
import type { ReviewFlag } from "@/lib/reviewer/types";
import type { ProjectOption } from "@/components/ProjectPicker";
import { activePanel, stepLabel, STEP_LABEL } from "@/lib/flow/presentation";
import { brand } from "@/theme-tokens";
import StatusChip from "@/components/StatusChip";
import FileAnalyzeDialog from "@/app/dashboard/files/FileAnalyzeDialog";
import ReconcileDialog from "@/app/dashboard/files/ReconcileDialog";
import ProposeRecordsDialog from "@/app/dashboard/files/ProposeRecordsDialog";
import ReviewPanel from "@/app/dashboard/decision-records/[id]/review/ReviewPanel";

const PANEL_CARD_SX = {
  borderColor: brand.hairline,
  bgcolor: "#fff",
} as const;

/** Short, honest copy for each step's "run" card — what the step does, no promises about results. */
const RUN_COPY: Record<StepKey, string> = {
  analyze:
    "Read this file and suggest tags for the skills, roles, and deliverables it shows. Tags drive the gap map at the end. Nothing is saved until you approve.",
  reconcile:
    "Compare this file against your existing evidence and surface any conflicts or overlaps. Nothing is changed in your records.",
  propose:
    "Read this file and draft a project and evidence records it supports. Nothing is saved until you approve.",
  interview:
    "Walk through the decisions behind this work in your own words — timeline-anchored when a project was created.",
  review:
    "Check the saved record against your evidence for anything unsupported, overstated, or vague.",
};

const RUN_BUTTON: Record<StepKey, string> = {
  analyze: "Analyze this file",
  reconcile: "Check for conflicts",
  propose: "Propose records",
  interview: "Start the interview",
  review: "Run the review",
};

/** The callbacks the wizard container wires to the orchestrator Server Actions. */
export type FlowStepHandlers = {
  onAdvance: () => void;
  onCompleteStep: () => void;
  onSkip: () => void;
  onRetry: () => void;
  onSkipFailed: () => void;
};

type Props = {
  /** The focused file's inner step FSM (single-file run, or the focused file of a project run). */
  state: OrchestrationState;
  proposal: StepProposal | null;
  pending: boolean;
  error: string | null;
  fileId: string;
  fileName: string;
  interviewComplete: boolean;
  reviewRecordId: string | null;
  projects: ProjectOption[];
} & FlowStepHandlers;

/**
 * The reusable inner body of the guided-flow wizard: the per-step panels for ONE focused file. Both
 * the single-file `FlowWizard` and the project `ProjectFlowWizard` render it, so the step UX (and
 * each agent's own accept-only HITL gate) is written once. It drives ONLY the orchestrator Server
 * Actions through the injected handlers and reuses each agent's existing review/save component; it
 * adds no reasoning and never saves evidence itself (AC1/AC2). The caller owns the rail and the
 * terminal (complete) surface — this renders nothing when the run is complete.
 */
export default function FlowStepBody({
  state,
  proposal,
  pending,
  error,
  fileId,
  fileName,
  interviewComplete,
  reviewRecordId,
  projects,
  onAdvance,
  onCompleteStep,
  onSkip,
  onRetry,
  onSkipFailed,
}: Props) {
  const panel = activePanel(state);
  const cursor = state.cursor;

  return (
    <Stack spacing={3}>
      {error ? (
        <Alert severity="error" role="alert">
          {error}
        </Alert>
      ) : null}

      {pending ? (
        <Stack
          direction="row"
          spacing={1.5}
          sx={{ alignItems: "center", py: 1 }}
        >
          <CircularProgress size={20} aria-hidden="true" />
          <Typography role="status">Working…</Typography>
        </Stack>
      ) : null}

      {panel === "run" && cursor ? (
        <RunPanel
          step={cursor}
          disabled={pending}
          onRun={onAdvance}
          onSkip={onSkip}
        />
      ) : null}

      {panel === "review" && cursor ? (
        <ReviewStepPanel
          step={cursor}
          fileId={fileId}
          fileName={fileName}
          proposal={proposal}
          reviewRecordId={reviewRecordId}
          disabled={pending}
          onSaved={onCompleteStep}
          onSkip={onSkip}
          projects={projects}
        />
      ) : null}

      {panel === "interview" ? (
        <InterviewPanel
          interviewComplete={interviewComplete}
          disabled={pending}
          onDone={onCompleteStep}
          onSkip={onSkip}
        />
      ) : null}

      {panel === "failed" ? (
        <FailedPanel
          step={state.failureStep}
          disabled={pending}
          onRetry={onRetry}
          onSkip={onSkipFailed}
        />
      ) : null}
    </Stack>
  );
}

/** A step the flow hasn't run yet: explain it and offer to run or skip it. */
function RunPanel({
  step,
  disabled,
  onRun,
  onSkip,
}: {
  step: StepKey;
  disabled: boolean;
  onRun: () => void;
  onSkip: () => void;
}) {
  return (
    <Card variant="outlined" sx={PANEL_CARD_SX}>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="h6" component="h2">
            {STEP_LABEL[step]}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {RUN_COPY[step]}
          </Typography>
          <Stack direction="row" spacing={1.5}>
            <Button
              variant="contained"
              onClick={onRun}
              disabled={disabled}
              sx={{ bgcolor: "#c2561f", "&:hover": { bgcolor: "#a84716" } }}
            >
              {RUN_BUTTON[step]}
            </Button>
            <Button variant="text" onClick={onSkip} disabled={disabled}>
              Skip this step
            </Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

/** A proposed step: render the agent's OWN review/save component for the proposal, then advance. */
function ReviewStepPanel({
  step,
  fileId,
  fileName,
  proposal,
  reviewRecordId,
  disabled,
  onSaved,
  onSkip,
  projects,
}: {
  step: StepKey;
  fileId: string;
  fileName: string;
  proposal: StepProposal | null;
  reviewRecordId: string | null;
  disabled: boolean;
  onSaved: () => void;
  onSkip: () => void;
  projects: ProjectOption[];
}) {
  // Use the orchestrator's already-computed proposal when it's in hand (fresh advance); on reopen
  // it's null and each component self-fetches its own pass.
  const payload = proposal && proposal.step === step ? proposal.payload : null;

  return (
    <Card variant="outlined" sx={PANEL_CARD_SX}>
      <CardContent>
        <Stack spacing={2}>
          <Stack
            direction="row"
            spacing={1.5}
            sx={{ alignItems: "center", flexWrap: "wrap" }}
          >
            <Typography variant="h6" component="h2">
              {STEP_LABEL[step]}
            </Typography>
            <StatusChip label="Needs your review" tone="blue" />
          </Stack>

          {step === "analyze" ? (
            <FileAnalyzeDialog
              fileId={fileId}
              fileName={fileName}
              onSaved={() => onSaved()}
              triggerLabel="Review tags"
              initialProposal={
                payload ? (payload as FileAnalysisResult) : undefined
              }
            />
          ) : null}

          {step === "reconcile" ? (
            <ReconcileDialog
              fileId={fileId}
              fileName={fileName}
              onSaved={onSaved}
              triggerLabel="Review conflicts"
              initialProposal={
                payload ? (payload as FileReconciliation) : undefined
              }
            />
          ) : null}

          {step === "propose" ? (
            <ProposeRecordsDialog
              fileId={fileId}
              fileName={fileName}
              projects={projects}
              onSaved={onSaved}
              triggerLabel="Review proposed records"
              initialProposal={payload ? (payload as FileProposal) : undefined}
            />
          ) : null}

          {step === "review" ? (
            reviewRecordId ? (
              <ReviewPanel
                recordId={reviewRecordId}
                alreadyReviewed={false}
                priorFlags={[]}
                hideBackLink
                onAccepted={onSaved}
                initialProposal={
                  payload
                    ? {
                        flags:
                          (payload as { state?: { flags?: ReviewFlag[] } })
                            .state?.flags ?? [],
                      }
                    : undefined
                }
              />
            ) : (
              <Typography variant="body2" color="text.secondary">
                There’s no saved record from this file to review yet. Skip this
                step, or go back and approve a record in the propose step first.
              </Typography>
            )
          ) : null}

          <Box>
            <Button variant="text" onClick={onSkip} disabled={disabled}>
              Skip this step
            </Button>
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}

/** The interview sub-flow: hand off to its existing UI, mark done once its session completes. */
function InterviewPanel({
  interviewComplete,
  disabled,
  onDone,
  onSkip,
}: {
  interviewComplete: boolean;
  disabled: boolean;
  onDone: () => void;
  onSkip: () => void;
}) {
  return (
    <Card variant="outlined" sx={PANEL_CARD_SX}>
      <CardContent>
        <Stack spacing={2}>
          <Stack
            direction="row"
            spacing={1.5}
            sx={{ alignItems: "center", flexWrap: "wrap" }}
          >
            <Typography variant="h6" component="h2">
              {STEP_LABEL.interview}
            </Typography>
            <StatusChip
              label={interviewComplete ? "Interview complete" : "In progress"}
              tone={interviewComplete ? "green" : "blue"}
            />
          </Stack>
          {interviewComplete ? (
            <>
              <Typography variant="body2" color="text.secondary">
                Your interview is finished and its records are saved. Mark this
                step done to continue to the review.
              </Typography>
              <Stack direction="row" spacing={1.5}>
                <Button
                  variant="contained"
                  onClick={onDone}
                  disabled={disabled}
                  sx={{ bgcolor: "#c2561f", "&:hover": { bgcolor: "#a84716" } }}
                >
                  Mark interview done &amp; continue
                </Button>
              </Stack>
            </>
          ) : (
            <>
              <Typography variant="body2" color="text.secondary">
                The interview runs on its own page and saves through its own
                approval gate. Continue there, then come back — this step
                completes once that session is done.
              </Typography>
              <Stack direction="row" spacing={1.5}>
                <Button
                  variant="contained"
                  href="/dashboard/interview"
                  sx={{ bgcolor: "#c2561f", "&:hover": { bgcolor: "#a84716" } }}
                >
                  Continue the interview
                </Button>
                <Button variant="text" onClick={onSkip} disabled={disabled}>
                  Skip this step
                </Button>
              </Stack>
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

/** A failed step: your saved work is safe; retry just this step, skip it, or leave for later. */
function FailedPanel({
  step,
  disabled,
  onRetry,
  onSkip,
}: {
  step: StepKey | null;
  disabled: boolean;
  onRetry: () => void;
  onSkip: () => void;
}) {
  const label = stepLabel(step);
  return (
    <Stack spacing={2}>
      <Alert severity="warning" sx={{ alignItems: "center" }}>
        The {label} step couldn’t finish. No records were lost — every step you
        approved before it is still saved.
      </Alert>
      <Card variant="outlined" sx={PANEL_CARD_SX}>
        <CardContent>
          <Stack spacing={2}>
            <Typography variant="h6" component="h2">
              Resume from the {label} step
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Retrying re-runs only this step. Your already-approved saves stay
              exactly as they are.
            </Typography>
            <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap" }}>
              <Button
                variant="contained"
                onClick={onRetry}
                disabled={disabled}
                sx={{ bgcolor: "#c2561f", "&:hover": { bgcolor: "#a84716" } }}
              >
                Retry {label.toLowerCase()}
              </Button>
              <Button variant="outlined" onClick={onSkip} disabled={disabled}>
                Skip this step
              </Button>
              <Button variant="text" href="/dashboard/files">
                Leave for later
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
