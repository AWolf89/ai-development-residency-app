import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import { createClient } from "@/lib/supabase/server";
import { getFileDetail } from "@/lib/files/queries";
import { formatBytes } from "@/lib/files/mappers";
import { createSupabaseFileRepository } from "@/lib/files/repository";
import { selectPreviewKind } from "@/lib/files/preview";
import { getProjects } from "@/lib/projects/queries";
import { getDecisionRecords } from "@/lib/decision-records/queries";
import { getCompletedRunFileIds } from "@/lib/flow/queries";
import PageHeading from "@/components/PageHeading";
import Typography from "@mui/material/Typography";
import FileActions from "../FileActions";
import FileHubPanel from "./FileHubPanel";
import FileViewer from "./FileViewer";

/** How long a view URL stays valid (seconds). Short-lived by design. */
const VIEW_URL_TTL_SECONDS = 300;

const PAGE_SX = {
  px: { xs: 2, md: 7 },
  py: { xs: 4, md: 6 },
  maxWidth: 1180,
} as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return {};
  const file = await getFileDetail(supabase, user.id, id);
  return file ? { title: file.fileName } : {};
}

export default async function FileDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const file = await getFileDetail(supabase, user.id, id);
  if (!file) {
    notFound();
  }

  const [projectRows, records, coveredIds] = await Promise.all([
    getProjects(supabase, user.id),
    getDecisionRecords(supabase, user.id),
    getCompletedRunFileIds(supabase),
  ]);
  const projects = projectRows.map((p) => ({ id: p.id, name: p.name }));
  const covered = coveredIds.has(file.id);

  // Mint a short-lived signed URL so the owner can view the stored file inline.
  // Best-effort: a signing failure must not break the rest of the page, so the
  // viewer is simply omitted and the metadata hub still renders.
  const viewKind = selectPreviewKind(file.mimeType);
  let viewUrl: string | null = null;
  try {
    const fileRepo = createSupabaseFileRepository(supabase);
    viewUrl = await fileRepo.createSignedUrl(
      file.storagePath,
      VIEW_URL_TTL_SECONDS
    );
  } catch {
    viewUrl = null;
  }

  return (
    <Box sx={PAGE_SX}>
      <Stack spacing={4}>
        <PageHeading
          title={file.fileName}
          subtitle={`${formatBytes(file.sizeBytes)} · Uploaded ${new Date(
            file.createdAt
          ).toLocaleDateString()}`}
        />
        <Link href="/dashboard/files" variant="body2">
          ← Back to your files
        </Link>

        <Divider />

        <Stack spacing={1.5}>
          <Typography variant="h6" component="h2">
            Build evidence
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Walk this file through the guided flow — analyze, reconcile,
            propose, interview, review — approving each step. Use the ⋯ menu to
            run a single step on its own.
          </Typography>
          <FileActions
            fileId={file.id}
            fileName={file.fileName}
            projects={projects}
            covered={covered}
          />
        </Stack>

        <Divider />

        <Stack spacing={1.5}>
          <Typography variant="h6" component="h2">
            Preview
          </Typography>
          {viewUrl ? (
            <FileViewer
              fileName={file.fileName}
              kind={viewKind}
              url={viewUrl}
            />
          ) : (
            <Typography variant="body2" color="text.secondary">
              This file can&rsquo;t be previewed right now. Try reloading the
              page.
            </Typography>
          )}
        </Stack>

        <Divider />

        <FileHubPanel
          fileId={file.id}
          initialCaption={file.caption ?? ""}
          initialProjectId={file.projectId ?? ""}
          projects={projects}
          linkedRecords={file.linkedRecords}
          records={records.map((r) => ({ id: r.id, title: r.title }))}
        />
      </Stack>
    </Box>
  );
}
