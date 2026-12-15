import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { STATIC_TITLES } from "@/lib/metadata/titles";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { createClient } from "@/lib/supabase/server";
import { getFiles } from "@/lib/files/queries";
import {
  getRunAction,
  startRunAction,
  startProjectRunAction,
} from "@/lib/orchestrator/actions";
import { getFlowRunMeta, getProjectRunMeta } from "@/lib/flow/queries";
import { getProjectMap } from "@/lib/flow/project-map-queries";
import { getProjects } from "@/lib/projects/queries";
import { serifStack } from "@/theme-tokens";
import FlowStart from "./FlowStart";
import FlowWizard from "./FlowWizard";
import ProjectFlowWizard from "./ProjectFlowWizard";

const PAGE_SX = {
  px: { xs: 2, md: 7 },
  py: { xs: 4, md: 6 },
  maxWidth: 1180,
} as const;

/**
 * The guided-flow wizard page (MVP 2 Phase 4 follow-up). UI only: it reads the run position via the
 * existing `getRunAction` (and a read-only metadata query for the heading / interview status), then
 * drives the orchestrator Server Actions through the client wizard. It adds no reasoning and no new
 * save path — every side effect still goes through each agent's own HITL gate (AC1/AC2).
 *
 *  - `?run=<id>`     → rehydrate that run and resume where the user left off (AC3). A project run
 *                      renders the project wizard (per-file progress); a single-file run the file one.
 *  - `?project=<id>` → start a fresh PROJECT run and redirect to its `?run=<id>` (card 61, ADR-0035).
 *  - `?file=<id>`    → start a fresh single-file run and redirect to its `?run=<id>`.
 *  - neither         → the start screen: pick an uploaded file to begin.
 */
export const metadata: Metadata = { title: STATIC_TITLES.flow };

export default async function FlowPage({
  searchParams,
}: {
  searchParams: Promise<{ run?: string; file?: string; project?: string }>;
}) {
  const { run, file, project } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Start from a specific project: fan out over its files, then hand off to its stable run URL. The
  // project page guards the empty-project case before linking here, so a run started here has files.
  if (!run && project) {
    const result = await startProjectRunAction({ projectId: project });
    redirect(`/dashboard/flow?run=${result.runId}`);
  }

  // Start from a specific file: begin a single-file run, then hand off to its stable run URL.
  if (!run && file) {
    const result = await startRunAction({ fileId: file });
    redirect(`/dashboard/flow?run=${result.runId}`);
  }

  if (run) {
    const result = await getRunAction({ runId: run });

    // A project run drives the project wizard: per-file progress around the focused file's steps.
    if (result.project) {
      const [projectMeta, focus, projectRows] = await Promise.all([
        getProjectRunMeta(supabase, run),
        getFlowRunMeta(supabase, run),
        getProjects(supabase, user.id),
      ]);
      if (projectMeta) {
        const fileNames = Object.fromEntries(
          projectMeta.files.map((f) => [f.id, f.name])
        );
        // The terminal project map is only needed (and only cheap to compute) once the run is complete;
        // otherwise the wizard fetches it client-side when the last file settles (card 62).
        const initialMap =
          result.project.status === "complete"
            ? await getProjectMap(supabase, user.id, projectMeta.projectId)
            : null;
        return (
          <Box sx={PAGE_SX}>
            <ProjectFlowWizard
              runId={run}
              projectId={projectMeta.projectId}
              projectName={projectMeta.projectName}
              fileNames={fileNames}
              initialState={result.state}
              initialProject={result.project}
              initialProposal={result.proposal}
              initialMap={initialMap}
              initialFocus={focus}
              projects={projectRows.map((p) => ({ id: p.id, name: p.name }))}
            />
          </Box>
        );
      }
      // Not a resolvable project run (not the user's): fall through to the start screen.
    } else {
      const [meta, projectRows] = await Promise.all([
        getFlowRunMeta(supabase, run),
        getProjects(supabase, user.id),
      ]);
      if (meta) {
        return (
          <Box sx={PAGE_SX}>
            <FlowWizard
              runId={run}
              fileId={meta.fileId}
              fileName={meta.fileName}
              interviewComplete={meta.interviewComplete}
              reviewRecordId={meta.reviewRecordId}
              initialState={result.state}
              initialProposal={result.proposal}
              initialQueue={result.queue}
              projects={projectRows.map((p) => ({ id: p.id, name: p.name }))}
            />
          </Box>
        );
      }
    }
    // A run id that isn't the user's (or was removed): fall through to the start screen.
  }

  const files = await getFiles(supabase, user.id);
  return (
    <Box sx={PAGE_SX}>
      <Stack spacing={4}>
        <Stack spacing={1}>
          <Typography
            component="h1"
            sx={{ fontFamily: serifStack, fontSize: { xs: 30, md: 44 }, m: 0 }}
          >
            Guided flow
          </Typography>
          <Typography color="text.secondary">
            Walk one document through analyze → reconcile → propose → interview
            → review, approving each step as you go.
          </Typography>
        </Stack>
        <FlowStart
          files={files.map((f) => ({
            id: f.id as string,
            fileName: f.file_name as string,
          }))}
        />
      </Stack>
    </Box>
  );
}
