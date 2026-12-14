import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { STATIC_TITLES } from "@/lib/metadata/titles";
import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import { createClient } from "@/lib/supabase/server";
import { getFiles } from "@/lib/files/queries";
import { mapFileRowToView } from "@/lib/files/mappers";
import {
  getFileTagsByFile,
  getNeedsReviewFileIds,
} from "@/lib/file-analysis/queries";
import { getProjects } from "@/lib/projects/queries";
import { getCompletedRunFileIds } from "@/lib/flow/queries";
import PageHeading from "@/components/PageHeading";
import EvidenceLibraryTabs from "@/components/EvidenceLibraryTabs";
import FilesManager from "./FilesManager";

const PAGE_SX = {
  px: { xs: 2, md: 7 },
  py: { xs: 4, md: 6 },
  maxWidth: 1180,
} as const;

export const metadata: Metadata = { title: STATIC_TITLES.files };

export default async function FilesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Route guard: signed-out visitors never see this page.
  if (!user) {
    redirect("/login");
  }

  // RLS guarantees only the signed-in user's own files come back.
  const rows = await getFiles(supabase, user.id);
  const files = rows.map(mapFileRowToView);
  const tagsByFile = await getFileTagsByFile(supabase);
  const needsReviewIds = await getNeedsReviewFileIds(supabase);
  // The user's existing projects, so Propose records can attach to one instead of creating a
  // duplicate (card 33). Just id + name for the picker.
  const projectRows = await getProjects(supabase, user.id);
  const projects = projectRows.map((p) => ({ id: p.id, name: p.name }));
  // Which files have finished a guided-flow run, so the row can read "Covered" (card 56, AC4).
  const coveredIds = await getCompletedRunFileIds(supabase);

  return (
    <Box sx={PAGE_SX}>
      <Stack spacing={4}>
        <EvidenceLibraryTabs />
        <PageHeading
          title="Upload files"
          subtitle={
            "Upload documents and images you want to cite as evidence — PDFs, images, text, or Word documents, up to 25 MB each. Only you can see your files."
          }
        />

        <Divider />

        <FilesManager
          userId={user.id}
          files={files}
          tagsByFile={tagsByFile}
          needsReviewIds={[...needsReviewIds]}
          projects={projects}
          coveredIds={[...coveredIds]}
        />
      </Stack>
    </Box>
  );
}
