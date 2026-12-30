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
import { collectHealthInputs } from "@/lib/evidence-health/signals";
import { buildHealth } from "@/lib/evidence-health/build";
import { collectSignals } from "@/lib/investigations/signals";
import { buildQueue } from "@/lib/investigations/build";
import { collapseQueue } from "@/lib/investigations/grouping";
import { getSavedSummary } from "@/lib/career-summary/queries";
import { getTagsBySource } from "@/lib/decision-records/record-reference-tags";
import {
  deriveDemonstratedSkills,
  claimsForSkill,
  parseSkill,
} from "@/lib/demonstrated-skills/derive";
import { skillsForClaim } from "@/lib/demonstrated-skills/claim-skills";
import { buildCompetenciesByClaim } from "@/lib/competencies/derive";
import { getSavedDifferentiators } from "@/lib/differentiators/queries";
import {
  getTargetRoles,
  getRequirementsForRoles,
} from "@/lib/target-roles/queries";
import { buildTargetRoleQuickList } from "@/lib/target-roles/quick-list";
import { accountDisplayName, accountInitial } from "@/lib/auth/account";
import { resolveDisplayName, greetingHeading } from "@/lib/profile/identity";
import PageHeading from "@/components/PageHeading";
import StatusChip from "@/components/StatusChip";
import ClaimsBrowser from "./ClaimsBrowser";
import ExportButton from "./ExportButton";
import AccountMenu from "./AccountMenu";
import DashboardSummaryBand from "./DashboardSummaryBand";
import EvidenceKpiRow from "./EvidenceKpiRow";
import RoleCoverageList from "./RoleCoverageList";
import TopInvestigations from "./TopInvestigations";
import TargetRolesQuickList from "./TargetRolesQuickList";

const PAGE_SX = {
  px: { xs: 2, md: 7 },
  py: { xs: 4, md: 6 },
  maxWidth: 1180,
} as const;

export const metadata: Metadata = { title: STATIC_TITLES.dashboard };

/**
 * The Career Profile home — a single-page dashboard (ADR-0032), not a tabbed hub. One scannable
 * screen laid out as: a summary band, the evidence-health KPI row, then a claims panel beside a
 * right rail (target-role coverage + top investigations) that stacks under the claims at narrow
 * widths. Each region is a labelled landmark with a clear heading and an honest empty state. The
 * rich content of the summary band (written summary, top skills, differentiators) is delivered by
 * later cards; this page is the reusable shell they plug into. Investigations has left the sidebar
 * (ADR-0032) but stays one click away via the "Outstanding investigations" KPI and the
 * top-investigations snapshot.
 */
export default async function DashboardPage({
  searchParams,
}: {
  // The skill filter lives in the URL (?skill=) so the server narrows the claims list and the
  // skill + competency filters combine (build order 47, AC4). Next 16 passes it as a promise.
  searchParams: Promise<{ skill?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Route guard: signed-out visitors never see this page.
  if (!user) {
    redirect("/login");
  }

  // The user's claims — their confirmed decision records, assembled with status, sources,
  // history and usage. RLS guarantees only their own rows come back.
  const claims = await getClaims(supabase, user.id);
  const summary = summarize(claims);

  // Evidence-health indicators (plan §6.6): a derive-on-read projection over existing data —
  // claim lifecycle, the investigation queue, projects, and gap coverage. No single score.
  const health = buildHealth(await collectHealthInputs(supabase, user.id));

  // The prioritised Investigation Queue, for the glanceable snapshot (full queue lives at
  // /dashboard/investigations). Collapsed to the grouped view (F9) so one pasted JD shows as a
  // single per-role entry here and the "N open" chip matches the "Outstanding investigations" KPI.
  // Read-only projection; nothing is written here.
  const investigations = collapseQueue(
    buildQueue(await collectSignals(supabase, user.id))
  );

  // The saved career summary (build order 46) and the editable profile display name (build order
  // 40), read together from the one profile row. Generation and saving happen in the client region
  // via split server actions; nothing is written on this read.
  const { summary: savedSummary, displayName: profileName } =
    await getSavedSummary(supabase, user.id);

  // Top demonstrated skills (build order 47): a derive-on-read projection over the framework
  // "skills" tags on each claim's supporting sources (ADR-0020). No skills table, no stored state.
  // Sources are a claim's files AND its own backing record — an interview record's answer text is
  // tagged against the framework on accept (ADR-0037, AC6), so `getTagsBySource` merges the two.
  // The ?skill= filter is validated against the derived skills, then the claims list is narrowed
  // server-side so the skill and competency filters combine (AC4). Nothing is written here.
  const tagsByFile = await getTagsBySource(supabase);
  const skills = deriveDemonstratedSkills(claims, tagsByFile);
  const activeSkill = parseSkill((await searchParams).skill, skills);
  const shownClaims = activeSkill
    ? claimsForSkill(claims, tagsByFile, activeSkill)
    : claims;
  // The skills each shown claim proves, for its per-card chips (build order 53). Derived here so
  // the client component stays a Humble Object: it only renders the chips and toggles the filter.
  const skillsByClaim = Object.fromEntries(
    shownClaims.map((claim) => [claim.id, skillsForClaim(claim, tagsByFile)])
  );
  // The competencies each shown claim demonstrates (ADR-0037): derived here from the same grounded
  // skill tags via the curated rollup, so the facet tabs populate from evidence (no manual filing)
  // and the client component stays a Humble Object. Multi-valued — a claim can span several facets.
  const competenciesByClaim = buildCompetenciesByClaim(shownClaims, tagsByFile);

  // Differentiators (build order 48): the user's accepted, evidence-cited strengths + their
  // standing rejection list (so rejected ones are never re-suggested). Generation and curation
  // happen in the client region via split server actions; nothing is written on this read.
  const { accepted: differentiators, rejected: rejectedDifferentiators } =
    await getSavedDifferentiators(supabase, user.id);

  // Target roles for the right-rail quick-list (build order 49): the user's roles with their
  // requirement counts and provenance badges, linking to each role's overview. Derive-on-read
  // over existing reads (RLS-scoped); nothing is written and there is no new table.
  const targetRoles = await getTargetRoles(supabase, user.id);
  const roleRequirements = await getRequirementsForRoles(
    supabase,
    targetRoles.map((role) => role.id)
  );
  const targetRoleQuickList = buildTargetRoleQuickList(
    targetRoles,
    roleRequirements
  );

  // The account's identity (build order 40/52), taken only from the authenticated session (never
  // another user's). `resolvedName` is the best *actual* name — the editable profile name, else
  // the name a Google sign-in carried — used to greet in the header; `null` when none exists, so
  // the greeting falls back gracefully. The account-menu label still falls back to the email, then
  // "Account", so it is never empty. The Edit dialog is pre-filled with the profile/Google name.
  const resolvedName = resolveDisplayName(profileName, user);
  const menuLabel = resolvedName ?? accountDisplayName(user);

  return (
    <Box sx={PAGE_SX}>
      <Stack spacing={4}>
        <PageHeading
          title={greetingHeading(resolvedName)}
          subtitle={summaryLine(summary)}
          action={
            <Stack
              direction="row"
              spacing={1.5}
              sx={{ flexWrap: "wrap", alignItems: "center" }}
            >
              <Button
                href="/dashboard/decision-records/new"
                variant="contained"
              >
                + Add a record
              </Button>
              <ExportButton />
              <AccountMenu
                displayName={menuLabel}
                initial={accountInitial(menuLabel)}
                currentName={profileName ?? resolvedName ?? ""}
              />
            </Stack>
          }
        />

        {/* Region 1 — summary band (shell; rich content lands via later cards). */}
        <Box component="section" aria-label="Profile summary">
          <DashboardSummaryBand
            savedSummary={savedSummary}
            hasEvidence={claims.length > 0}
            skills={skills}
            activeSkill={activeSkill}
            differentiators={differentiators}
            rejectedDifferentiators={rejectedDifferentiators}
          />
        </Box>

        {/* Region 2 — evidence-health KPIs. */}
        <Box component="section" aria-labelledby="dashboard-health-heading">
          <Stack spacing={2}>
            <Box>
              <Typography
                id="dashboard-health-heading"
                variant="h6"
                component="h2"
              >
                Evidence health
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Specific, honest indicators of how well-supported your profile
                is — not a single score. Each links to the records behind it.
              </Typography>
            </Box>
            <EvidenceKpiRow indicators={health.indicators} />
          </Stack>
        </Box>

        {/* Regions 3–5 — claims panel beside a right rail that stacks under it at narrow
            widths (AC5): claims take the wider column, coverage + investigations the rail. */}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              md: "minmax(0, 2fr) minmax(0, 1fr)",
            },
            gap: 4,
            alignItems: "start",
          }}
        >
          {/* Region 3 — claims panel. */}
          <Box component="section" aria-labelledby="dashboard-claims-heading">
            <Stack spacing={2}>
              <Box>
                <Typography
                  id="dashboard-claims-heading"
                  variant="h6"
                  component="h2"
                >
                  Your claims
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Filter by competency, attributed from the skills your evidence
                  demonstrates. A claim can span several, so the facet counts
                  overlap. Each claim links to the records behind it.
                </Typography>
              </Box>
              {claims.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No claims yet. Add a decision record — from an interview, an
                  uploaded artifact, or your own recollection — and it appears
                  here as a claim, tagged by how well it is backed.
                </Typography>
              ) : (
                <ClaimsBrowser
                  claims={shownClaims}
                  activeSkill={activeSkill}
                  skillsByClaim={skillsByClaim}
                  competenciesByClaim={competenciesByClaim}
                />
              )}
            </Stack>
          </Box>

          {/* Right rail: regions 4 and 5. */}
          <Stack spacing={4}>
            {/* Region 4 — target-role coverage. */}
            <Box
              component="section"
              aria-labelledby="dashboard-coverage-heading"
            >
              <Stack spacing={2}>
                <Box>
                  <Typography
                    id="dashboard-coverage-heading"
                    variant="h6"
                    component="h2"
                  >
                    Target-role coverage
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Requirements backed by your evidence.
                  </Typography>
                </Box>
                <RoleCoverageList roleCoverage={health.roleCoverage} />
              </Stack>
            </Box>

            {/* Region 5 — top investigations snapshot. */}
            <Box
              component="section"
              aria-labelledby="dashboard-investigations-heading"
            >
              <Stack spacing={2}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: "center" }}
                >
                  <Typography
                    id="dashboard-investigations-heading"
                    variant="h6"
                    component="h2"
                  >
                    Top investigations
                  </Typography>
                  {investigations.length > 0 ? (
                    <StatusChip
                      label={`${investigations.length} open`}
                      tone="orange"
                    />
                  ) : null}
                </Stack>
                <TopInvestigations items={investigations} />
              </Stack>
            </Box>

            {/* Region 6 — "Your target roles" quick-list (build order 49). */}
            <Box
              component="section"
              aria-labelledby="dashboard-target-roles-heading"
            >
              <Stack spacing={2}>
                <Typography
                  id="dashboard-target-roles-heading"
                  variant="h6"
                  component="h2"
                >
                  Your target roles
                </Typography>
                <TargetRolesQuickList roles={targetRoleQuickList} />
              </Stack>
            </Box>
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
}
