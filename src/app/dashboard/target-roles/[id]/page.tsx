import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { createClient } from "@/lib/supabase/server";
import {
  getTargetRoleForOverview,
  getRequirementsForRoles,
} from "@/lib/target-roles/queries";
import { createSupabaseOverviewRepository } from "@/lib/target-roles/repository";
import { buildFrameworkOverview } from "@/lib/target-roles/overview";
import { requirementSourceTag } from "@/lib/target-roles/presentation";
import StatusChip from "@/components/StatusChip";
import PageHeading from "@/components/PageHeading";
import OverviewSections from "./OverviewSections";
import ConfirmMatchBanner from "./ConfirmMatchBanner";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createClient();
  const role = await getTargetRoleForOverview(supabase, id);
  if (!role) return {};
  return { title: role.title?.trim() || "Target role" };
}

const SUBTITLES = {
  linked: "What this role involves, from the Skills & Practices Framework.",
  suggested: "We found a likely framework match for this role.",
  none: "Based on the requirements you saved for this role.",
} as const;

export default async function TargetRoleOverviewPage({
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

  // RLS scopes this to the owner; a non-owner (or missing id) gets null -> 404.
  const role = await getTargetRoleForOverview(supabase, id);
  if (!role) {
    notFound();
  }

  const requirements = await getRequirementsForRoles(supabase, [id]);
  const overview = await buildFrameworkOverview(
    createSupabaseOverviewRepository(supabase),
    { title: role.title, sourceOccupationCode: role.source_occupation_code }
  );

  const sectionsEmpty =
    overview.kind === "linked" &&
    Object.values(overview.sections).every((items) => items.length === 0);
  const showSavedOnlyNote = overview.kind === "none" || sectionsEmpty;

  return (
    <Box sx={{ px: { xs: 2, md: 7 }, py: { xs: 4, md: 6 }, maxWidth: 820 }}>
      <Stack spacing={3}>
        <Link href="/dashboard">← Back to your profile</Link>
        <PageHeading
          title={role.title}
          subtitle={SUBTITLES[overview.kind]}
          action={
            <Button
              href={`/dashboard/target-roles/${role.id}/edit`}
              variant="outlined"
            >
              Edit
            </Button>
          }
        />

        {overview.kind === "suggested" ? (
          <ConfirmMatchBanner
            roleId={role.id}
            suggestionName={overview.jobFunction.name}
            suggestionCode={overview.jobFunction.code}
          />
        ) : null}

        {overview.kind === "linked" && !sectionsEmpty ? (
          <OverviewSections sections={overview.sections} />
        ) : null}

        {showSavedOnlyNote ? (
          <Typography variant="body2" color="text.secondary">
            This overview is based on the requirements you saved for this role.
          </Typography>
        ) : null}

        <Divider />

        <Stack spacing={1.5}>
          <Typography variant="h2" sx={{ fontSize: "1.1rem", fontWeight: 600 }}>
            Your saved requirements
          </Typography>
          {requirements.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No requirements saved for this role yet.
            </Typography>
          ) : (
            <Stack
              component="ul"
              spacing={0.75}
              sx={{ listStyle: "none", m: 0, p: 0 }}
            >
              {requirements.map((req) => {
                const tag = requirementSourceTag(req.source);
                return (
                  <Stack
                    key={req.id}
                    component="li"
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: "center", gap: 1 }}
                  >
                    {tag ? (
                      <StatusChip label={tag.label} tone={tag.tone} />
                    ) : null}
                    <Typography variant="body2">
                      {req.requirement_text}
                    </Typography>
                  </Stack>
                );
              })}
            </Stack>
          )}
        </Stack>
      </Stack>
    </Box>
  );
}
