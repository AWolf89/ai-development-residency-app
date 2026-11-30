import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { STATIC_TITLES } from "@/lib/metadata/titles";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { createClient } from "@/lib/supabase/server";
import { getProjectsOverview } from "@/lib/projects/queries";
import {
  computeProjectHealth,
  deriveDisplayStatus,
  type ProjectCardData,
} from "@/lib/projects/health";
import PageHeading from "@/components/PageHeading";
import EvidenceLibraryTabs from "@/components/EvidenceLibraryTabs";
import NewProjectButton from "./NewProjectButton";
import ProjectsList from "./ProjectsList";

const PAGE_SX = {
  px: { xs: 2, md: 7 },
  py: { xs: 4, md: 6 },
  maxWidth: 1180,
} as const;

export const metadata: Metadata = { title: STATIC_TITLES.projects };

export default async function ProjectsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const overview = await getProjectsOverview(supabase, user.id);

  // Build each card's health from its claim lifecycles (pure) — the list speaks in supported /
  // need-evidence / challenged and a derived display status, all from real rows (plan §6.2).
  const cards: ProjectCardData[] = overview.map(
    ({ project, claimLifecycles, sourceCount }) => {
      const health = computeProjectHealth(claimLifecycles);
      return {
        id: project.id,
        name: project.name,
        subtitle: [project.role, project.organisation, project.dateRangeLabel]
          .filter(Boolean)
          .join(" · "),
        status: deriveDisplayStatus(project.status, health),
        sourceCount,
        health,
      };
    }
  );

  return (
    <Box sx={PAGE_SX}>
      <Stack spacing={4}>
        <EvidenceLibraryTabs />
        <PageHeading
          title="Projects"
          subtitle="Each project groups the sources, decisions, and claims from one piece of work. Open one to build its evidence."
          action={<NewProjectButton />}
        />

        {cards.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No projects yet. Use “New project” to add one, then assign your
            evidence to it.
          </Typography>
        ) : (
          <ProjectsList cards={cards} />
        )}
      </Stack>
    </Box>
  );
}
