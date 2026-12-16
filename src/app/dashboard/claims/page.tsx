import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { STATIC_TITLES } from "@/lib/metadata/titles";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { createClient } from "@/lib/supabase/server";
import { getClaims } from "@/lib/claims/queries";
import { summarize, summaryLine } from "@/lib/claims/presentation";
import { getTagsBySource } from "@/lib/decision-records/record-reference-tags";
import { buildCompetenciesByClaim } from "@/lib/competencies/derive";
import PageHeading from "@/components/PageHeading";
import EvidenceLibraryTabs from "@/components/EvidenceLibraryTabs";
import ClaimsBrowser from "../ClaimsBrowser";

const PAGE_SX = {
  px: { xs: 2, md: 7 },
  py: { xs: 4, md: 6 },
  maxWidth: 1180,
} as const;

/**
 * Dedicated "Review claims" view (the sidebar's claims destination). It reuses the same
 * server-assembled claims and the interactive `ClaimsBrowser` as the profile page, but
 * focused on reviewing evidence rather than editing profile/target-role settings. Keeps its
 * own auth guard like every other signed-in page.
 */
export const metadata: Metadata = { title: STATIC_TITLES.claims };

export default async function ReviewClaimsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Route guard: signed-out visitors never see this page.
  if (!user) {
    redirect("/login");
  }

  // RLS guarantees only the signed-in user's own confirmed records come back.
  const claims = await getClaims(supabase, user.id);
  const summary = summarize(claims);

  // Competencies for the facet tabs (ADR-0037): derived on read from each claim's grounded
  // framework skill tags via the curated rollup — no manual filing, multi-valued membership.
  // `getTagsBySource` merges file tags with interview-record tags (ADR-0037, AC6) so a
  // self-reported record populates its facets from its own tagged answer text, not only "Unfiled".
  const tagsByFile = await getTagsBySource(supabase);
  const competenciesByClaim = buildCompetenciesByClaim(claims, tagsByFile);

  return (
    <Box sx={PAGE_SX}>
      <Stack spacing={4}>
        <EvidenceLibraryTabs />
        <PageHeading
          title="Review claims"
          subtitle={summaryLine(summary)}
          action={
            <Button href="/dashboard/decision-records/new" variant="contained">
              Add a record
            </Button>
          }
        />

        {claims.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No claims yet. Add a decision record — from an interview, an
            uploaded artifact, or your own recollection — and it appears here as
            a claim, tagged by how well it is backed.
          </Typography>
        ) : (
          <ClaimsBrowser
            claims={claims}
            competenciesByClaim={competenciesByClaim}
          />
        )}
      </Stack>
    </Box>
  );
}
