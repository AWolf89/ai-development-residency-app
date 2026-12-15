"use client";

import { useState, useTransition } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import {
  advanceRunAction,
  completeStepAction,
  getProjectMapAction,
  getRunFocusAction,
  resumeRunAction,
  skipFileAction,
  skipStepAction,
} from "@/lib/orchestrator/actions";
import type {
  OrchestrationRunResult,
  StepProposal,
} from "@/lib/orchestrator/orchestrator";
import type { OrchestrationState } from "@/lib/orchestrator/types";
import type { ProjectRunState } from "@/lib/orchestrator/cursor";
import type { FlowRunMeta } from "@/lib/flow/queries";
import type { ProjectMap } from "@/lib/flow/project-map";
import type { ProjectOption } from "@/components/ProjectPicker";
import {
  projectFileRail,
  projectHeadingCopy,
  type FileNames,
} from "@/lib/flow/project-presentation";
import { brand, serifStack } from "@/theme-tokens";
import FlowStepRail from "./FlowStepRail";
import FlowStepBody from "./FlowStepBody";
import ProjectFileRail from "./ProjectFileRail";
import ProjectMapPanel from "./ProjectMapPanel";

type Props = {
  runId: string;
  projectId: string;
  projectName: string;
  /** Names for every file in the run's coverage ledger, so the rail can label each (static per run). */
  fileNames: FileNames;
  /** The FOCUSED file's inner step FSM (or a fresh run when the project is complete). */
  initialState: OrchestrationState;
  /** The OUTER project-run state: the per-file coverage ledger + focused file. */
  initialProject: ProjectRunState;
  initialProposal: StepProposal | null;
  /**
   * The terminal project map (project-scoped Gap Check + Investigation Queue), present when the run is
   * already `complete` on first load; otherwise fetched client-side when the run reaches `complete`.
   */
  initialMap: ProjectMap | null;
  /** The focused file's display metadata (name / interview / review record), null when complete. */
  initialFocus: FlowRunMeta | null;
  projects: ProjectOption[];
};

const PANEL_CARD_SX = {
  borderColor: brand.hairline,
  bgcolor: "#fff",
} as const;

const PRIMARY_SX = {
  bgcolor: "#c2561f",
  "&:hover": { bgcolor: "#a84716" },
} as const;

/**
 * The PROJECT-scoped guided-flow wizard (card 61, ADR-0035). A thin client that drives ONLY the
 * existing orchestrator Server Actions — the SAME ones the single-file wizard uses, which detect a
 * project run and fan out over its files — and reuses the shared step body (`FlowStepBody`) for the
 * focused file's per-step panels (each with its agent's own accept-only HITL gate). Around them it
 * shows the project's per-file progress (`ProjectFileRail`, AC2), lets the user skip the whole file
 * (AC4), and resumes exactly where they left off on reopen (the server rehydrates the run — AC3). It
 * adds no reasoning and never saves evidence itself (AC1).
 */
export default function ProjectFlowWizard({
  runId,
  projectId,
  projectName,
  fileNames,
  initialState,
  initialProject,
  initialProposal,
  initialMap,
  initialFocus,
  projects,
}: Props) {
  const [inner, setInner] = useState<OrchestrationState>(initialState);
  const [project, setProject] = useState<ProjectRunState>(initialProject);
  const [proposal, setProposal] = useState<StepProposal | null>(
    initialProposal
  );
  const [map, setMap] = useState<ProjectMap | null>(initialMap);
  const [focus, setFocus] = useState<FlowRunMeta | null>(initialFocus);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function apply(result: OrchestrationRunResult) {
    setInner(result.state);
    if (result.project) setProject(result.project);
    setProposal(result.proposal);
  }

  /**
   * Run a Server Action, fold its result in, then either load the terminal project map (once the run
   * reaches `complete`) or refresh the focused file's metadata (its name, interview status, and the
   * record the review step needs) — the file in focus can change with the transition, so the panels
   * must re-label. A thrown error surfaces without losing position.
   */
  function drive(
    fn: () => Promise<OrchestrationRunResult>,
    failMessage: string
  ) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await fn();
        apply(result);
        const nextStatus = result.project?.status ?? project.status;
        if (nextStatus === "complete") {
          setMap(await getProjectMapAction({ runId }));
        } else {
          setFocus(await getRunFocusAction({ runId }));
        }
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

  // Skip the whole focused file and move to the next one (AC4).
  const skipThisFile = () =>
    drive(
      () => skipFileAction({ runId }),
      "Couldn't skip this file. Please try again."
    );

  // Retry a failed file: resume re-opens it (fresh inner run, prior files intact), then advance runs
  // its first step again.
  const retry = () =>
    drive(async () => {
      await resumeRunAction({ runId });
      return advanceRunAction({ runId });
    }, "Couldn't retry this file. Please try again.");

  // Skip a failed file: resume re-opens it, then skip the whole file so the project moves on.
  const skipFailedFile = () =>
    drive(async () => {
      await resumeRunAction({ runId });
      return skipFileAction({ runId });
    }, "Couldn't skip this file. Please try again.");

  const nodes = projectFileRail(project, fileNames);
  const { heading, subheading } = projectHeadingCopy(
    project,
    projectName,
    fileNames
  );

  const overlineSuffix =
    project.status === "complete"
      ? " · complete"
      : project.status === "failed"
        ? " · paused"
        : "";

  const focusedFileId = focus?.fileId ?? project.cursor ?? "";
  const focusedName =
    focus?.fileName ??
    (project.cursor ? (fileNames[project.cursor] ?? "this file") : "this file");

  return (
    <Stack spacing={4}>
      <Stack spacing={1}>
        <Typography
          variant="overline"
          sx={{ color: brand.tag.blue.fg, letterSpacing: 0.8 }}
        >
          Guided flow · project{overlineSuffix}
        </Typography>
        <Typography
          component="h1"
          sx={{ fontFamily: serifStack, fontSize: { xs: 28, md: 40 }, m: 0 }}
        >
          {heading}
        </Typography>
        <Typography color="text.secondary">{subheading}</Typography>
      </Stack>

      <Card variant="outlined" sx={PANEL_CARD_SX}>
        <CardContent>
          <Typography
            component="h2"
            sx={{
              textTransform: "uppercase",
              letterSpacing: 0.6,
              fontSize: 12,
              fontWeight: 700,
              color: "text.secondary",
              mb: 1,
            }}
          >
            Files in this project
          </Typography>
          <ProjectFileRail nodes={nodes} />
        </CardContent>
      </Card>

      {project.status === "complete" ? (
        <ProjectCompletePanel
          map={map}
          pending={pending}
          projectId={projectId}
          projectName={projectName}
        />
      ) : project.status === "failed" ? (
        <ProjectFailedPanel
          fileName={focusedName}
          pending={pending}
          error={error}
          onRetry={retry}
          onSkipFile={skipFailedFile}
        />
      ) : (
        <Stack spacing={3}>
          <Box>
            <Typography
              variant="h6"
              component="h2"
              sx={{ fontFamily: serifStack }}
            >
              {focusedName}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Work through each step for this file, then move on to the next.
            </Typography>
          </Box>
          <FlowStepRail state={inner} />
          <FlowStepBody
            state={inner}
            proposal={proposal}
            pending={pending}
            error={error}
            fileId={focusedFileId}
            fileName={focusedName}
            interviewComplete={focus?.interviewComplete ?? false}
            reviewRecordId={focus?.reviewRecordId ?? null}
            projects={projects}
            onAdvance={advance}
            onCompleteStep={completeStep}
            onSkip={skipStep}
            onRetry={retry}
            onSkipFailed={skipFailedFile}
          />
          <Box>
            <Button
              variant="text"
              onClick={skipThisFile}
              disabled={pending}
              sx={{ color: "text.secondary" }}
            >
              Skip this whole file &amp; go to the next
            </Button>
          </Box>
        </Stack>
      )}
    </Stack>
  );
}

/** A failed file: prior files' saves are safe; retry the whole file or skip it and move on. */
function ProjectFailedPanel({
  fileName,
  pending,
  error,
  onRetry,
  onSkipFile,
}: {
  fileName: string;
  pending: boolean;
  error: string | null;
  onRetry: () => void;
  onSkipFile: () => void;
}) {
  return (
    <Stack spacing={2}>
      {error ? (
        <Alert severity="error" role="alert">
          {error}
        </Alert>
      ) : null}
      <Alert severity="warning" sx={{ alignItems: "center" }}>
        A step on {fileName} couldn’t finish. No records were lost — every file
        you finished before it is still saved.
      </Alert>
      <Card variant="outlined" sx={PANEL_CARD_SX}>
        <CardContent>
          <Stack spacing={2}>
            <Typography variant="h6" component="h2">
              Resume {fileName}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Retrying re-opens this file from the start. Your already-finished
              files stay exactly as they are.
            </Typography>
            <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap" }}>
              <Button
                variant="contained"
                onClick={onRetry}
                disabled={pending}
                sx={PRIMARY_SX}
              >
                Retry this file
              </Button>
              <Button
                variant="outlined"
                onClick={onSkipFile}
                disabled={pending}
              >
                Skip this file
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}

/**
 * The project run's terminal surface (card 62, ADR-0035): the whole-project map — a project-scoped Gap
 * Check + Investigation Queue (`ProjectMapPanel`). The map is fetched server-side when the run is
 * already complete on load, and client-side the moment the last file settles; while that fetch is in
 * flight this shows a spinner. A null map after the fetch (a run no longer resolvable) falls back to a
 * link out rather than a blank screen.
 */
function ProjectCompletePanel({
  map,
  pending,
  projectId,
  projectName,
}: {
  map: ProjectMap | null;
  pending: boolean;
  projectId: string;
  projectName: string;
}) {
  if (!map) {
    return (
      <Card variant="outlined" sx={PANEL_CARD_SX}>
        <CardContent>
          {pending ? (
            <Stack
              direction="row"
              spacing={1.5}
              sx={{ alignItems: "center" }}
              role="status"
            >
              <CircularProgress size={20} />
              <Typography variant="body2" color="text.secondary">
                Building your project map…
              </Typography>
            </Stack>
          ) : (
            <Stack spacing={2}>
              <Typography variant="body2" color="text.secondary">
                Your project is finished. Open the gap check and the
                investigation queue to see what {projectName} demonstrates and
                what to chase next.
              </Typography>
              <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap" }}>
                <Button
                  variant="contained"
                  href="/dashboard/gap-check"
                  sx={PRIMARY_SX}
                >
                  Open the gap check
                </Button>
                <Button variant="outlined" href="/dashboard/investigations">
                  Open the queue
                </Button>
                <Button
                  variant="outlined"
                  href={`/dashboard/projects/${projectId}`}
                >
                  Back to {projectName}
                </Button>
              </Stack>
            </Stack>
          )}
        </CardContent>
      </Card>
    );
  }
  return (
    <ProjectMapPanel
      map={map}
      projectId={projectId}
      projectName={projectName}
    />
  );
}
