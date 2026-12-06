import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { serifStack } from "@/theme-tokens";
import CareerSummary from "./CareerSummary";
import TopSkills from "./TopSkills";
import Differentiators from "./Differentiators";
import type { DemonstratedSkill } from "@/lib/demonstrated-skills/types";
import type { Differentiator } from "@/lib/differentiators/types";

/**
 * Region 1 of the single-page Career Profile dashboard (ADR-0032): the summary band.
 *
 * Hosts the career summary (build order 46) — generated from the user's evidence, editable, saved
 * only on accept — beside a right column that stacks the top demonstrated skills (build order 47,
 * evidence-derived tags that filter the claims list) and the differentiators (build order 48,
 * curated evidence-cited strengths). Display-only Server Component: it renders the heading and
 * composes the client regions, which own their own interaction and empty states (a placeholder,
 * never a fabricated bio; a ghost affordance when nothing is backed yet).
 */
export default function DashboardSummaryBand({
  savedSummary,
  hasEvidence,
  skills,
  activeSkill,
  differentiators,
  rejectedDifferentiators,
}: {
  /** The user's saved career summary, or null when none is written yet. */
  savedSummary: string | null;
  /** Whether the user has any evidence to ground a summary (drives the placeholder, AC3). */
  hasEvidence: boolean;
  /** Top demonstrated skills, ranked by backing evidence (build order 47). */
  skills: DemonstratedSkill[];
  /** The skill currently filtering the claims list, or null. */
  activeSkill: string | null;
  /** Accepted differentiators (build order 48). */
  differentiators: Differentiator[];
  /** Normalized text of rejected differentiators, so they are not re-suggested. */
  rejectedDifferentiators: string[];
}) {
  return (
    <Card variant="outlined">
      <CardContent>
        <Stack spacing={2}>
          <Typography
            component="h2"
            sx={{ fontFamily: serifStack, fontSize: { xs: 22, md: 26 }, m: 0 }}
          >
            Your career at a glance
          </Typography>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                md: "minmax(0, 2fr) minmax(0, 1fr)",
              },
              gap: { xs: 3, md: 4 },
              alignItems: "start",
            }}
          >
            <CareerSummary
              initialSummary={savedSummary}
              hasEvidence={hasEvidence}
            />
            <Stack spacing={3}>
              <TopSkills skills={skills} activeSkill={activeSkill} />
              <Differentiators
                initialAccepted={differentiators}
                initialRejected={rejectedDifferentiators}
                hasEvidence={hasEvidence}
              />
            </Stack>
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}
