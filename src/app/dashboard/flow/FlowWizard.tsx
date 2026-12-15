"use client";

import { useState, useTransition } from "react";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import {
  advanceRunAction,
  completeStepAction,
  resumeRunAction,
  skipStepAction,
} from "@/lib/orchestrator/actions";
import type {
  OrchestrationRunResult,
  StepProposal,
} from "@/lib/orchestrator/orchestrator";
import type { OrchestrationState } from "@/lib/orchestrator/types";
import type { InvestigationItem } from "@/lib/investigations/types";
import type { ProjectOption } from "@/components/ProjectPicker";
import { activePanel, stepLabel } from "@/lib/flow/presentation";
import { brand, serifStack } from "@/theme-tokens";
import InvestigationsView from "@/app/dashboard/investigations/InvestigationsView";
import FlowStepRail from "./FlowStepRail";
import FlowStepBody from "./FlowStepBody";

type Props = {
  runId: string;
  fileId: string;
  fileName: string;
  interviewComplete: boolean;
  reviewRecordId: string | null;
  initialState: OrchestrationState;
  initialProposal: StepProposal | null;
  initialQueue: InvestigationItem[] | null;
  /** The user's existing projects, forwarded to the propose step so it can attach to one (card 33). */
  projects: ProjectOption[];
};

const PANEL_CARD_SX = {
  borderColor: brand.hairline,
  bgcolor: "#fff",
} as const;

/**
 * The single-file guided-flow wizard (MVP 2 Phase 4 follow-up). A thin client that drives ONLY the
 * existing orchestrator Server Actions and reuses the shared step body (`FlowStepBody`) for the
 * per-step panels, each of which calls its agent's own accept-only save (its HITL gate — AC2). It
 * adds no reasoning and never saves evidence itself (AC1). The durable rail comes from the run's
 * state; reopening the page rehydrates where the user left off (AC3). A failed step offers Retry with
 * prior saves intact (AC4). All state lives in the tested backend; this orchestrates clicks, not data.
 */
export default function FlowWizard({
  runId,
  fileId,
  fileName,
  interviewComplete,
  reviewRecordId,
  initialState,
  initialProposal,
  initialQueue,
  projects,
}: Props) {
  const [state, setState] = useState<OrchestrationState>(initialState);
  const [proposal, setProposal] = useState<StepProposal | null>(
    initialProposal
  );
  const [queue, setQueue] = useState<InvestigationItem[] | null>(initialQueue);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function apply(result: OrchestrationRunResult) {
    setState(result.state);
    setProposal(result.proposal);
    setQueue(result.queue);
  }

  /** Run a Server Action and fold its result in; a thrown error surfaces without losing position. */
  function drive(
    fn: () => Promise<OrchestrationRunResult>,
    failMessage: string
  ) {
    setError(null);
    startTransition(async () => {
      try {
        apply(await fn());
      } catch {
        setError(failMessage);
      }
    });
  }

  const advance = () =>
    drive(
      () => advanceRunAction({ runId }),
      "Couldn't start this step. Please try again."
    );

  /** The agent's own HITL save already ran inside the step component; record it and advance. */
  const completeStep = () =>
    drive(
      () => completeStepAction({ runId }),
      "Your save went through, but advancing the flow failed. Reload to continue."
    );

  const skipStep = () =>
    drive(
      () => skipStepAction({ runId }),
      "Couldn't skip this step. Please try again."
    );

  // Retry a failed step: reopen it (resume), then run its propose entry point again. Prior saves
  // are untouched by both (AC4).
  const retry = () =>
    drive(async () => {
      await resumeRunAction({ runId });
      return advanceRunAction({ runId });
    }, "Couldn't retry this step. Please try again.");

  // Skip past a failed step: reopen it, then skip it so the flow moves on.
  const skipFailed = () =>
    drive(async () => {
      await resumeRunAction({ runId });
      return skipStepAction({ runId });
    }, "Couldn't skip this step. Please try again.");

  const panel = activePanel(state);

  const heading =
    panel === "complete"
      ? `Evidence from ${fileName} is in`
      : panel === "failed"
        ? "A step didn’t finish — your saved work is safe"
        : `Let’s build evidence from ${fileName}`;

  const subheading =
    panel === "complete"
      ? "Every step you approved is saved. Here’s what to look at next."
      : panel === "failed"
        ? `The ${stepLabel(state.failureStep)} step hit an error. Everything you approved before it is safe.`
        : "Each step runs for you. You review and approve before anything is saved.";

  return (
    <Stack spacing={4}>
      <Stack spacing={1}>
        <Typography
          variant="overline"
          sx={{ color: brand.tag.blue.fg, letterSpacing: 0.8 }}
        >
          Guided flow
          {panel === "complete"
            ? " · complete"
            : panel === "failed"
              ? " · paused"
              : ""}
        </Typography>
        <Typography
          component="h1"
          sx={{ fontFamily: serifStack, fontSize: { xs: 28, md: 40 }, m: 0 }}
        >
          {heading}
        </Typography>
        <Typography color="text.secondary">{subheading}</Typography>
      </Stack>

      <FlowStepRail state={state} />

      {panel === "complete" ? (
        <CompletePanel queue={queue} />
      ) : (
        <FlowStepBody
          state={state}
          proposal={proposal}
          pending={pending}
          error={error}
          fileId={fileId}
          fileName={fileName}
          interviewComplete={interviewComplete}
          reviewRecordId={reviewRecordId}
          projects={projects}
          onAdvance={advance}
          onCompleteStep={completeStep}
          onSkip={skipStep}
          onRetry={retry}
          onSkipFailed={skipFailed}
        />
      )}
    </Stack>
  );
}

/** The terminal surface: the derived Investigation Queue plus the next moves. */
function CompletePanel({ queue }: { queue: InvestigationItem[] | null }) {
  const items = queue ?? [];
  return (
    <Stack spacing={3}>
      <Card variant="outlined" sx={PANEL_CARD_SX}>
        <CardContent>
          <Stack spacing={2}>
            <Stack
              direction="row"
              spacing={1.5}
              sx={{ alignItems: "center", flexWrap: "wrap" }}
            >
              <Typography variant="h6" component="h2">
                Investigation queue
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Derived from your evidence · {items.length} item
                {items.length === 1 ? "" : "s"}
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              What to investigate next, highest-impact first.
            </Typography>
            <InvestigationsView items={items} />
          </Stack>
        </CardContent>
      </Card>
      <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap" }}>
        <Button
          variant="contained"
          href="/dashboard/investigations"
          sx={{ bgcolor: "#c2561f", "&:hover": { bgcolor: "#a84716" } }}
        >
          Open the full queue
        </Button>
        <Button variant="outlined" href="/dashboard/flow">
          Start another file
        </Button>
      </Stack>
    </Stack>
  );
}
