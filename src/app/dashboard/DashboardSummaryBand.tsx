import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { serifStack } from "@/theme-tokens";
import CareerSummary from "./CareerSummary";

/**
 * Region 1 of the single-page Career Profile dashboard (ADR-0032): the summary band.
 *
 * Hosts the career summary (build order 46) — generated from the user's evidence, editable, saved
 * only on accept. Top demonstrated skills and differentiators (build order 47/48) will join this
 * band as their own cards plug in. Display-only Server Component: it renders the heading and
 * composes the client `CareerSummary`, which owns the generate/edit/accept flow and its own empty
 * state (a placeholder, never a fabricated bio).
 */
export default function DashboardSummaryBand({
  savedSummary,
  hasEvidence,
}: {
  /** The user's saved career summary, or null when none is written yet. */
  savedSummary: string | null;
  /** Whether the user has any evidence to ground a summary (drives the placeholder, AC3). */
  hasEvidence: boolean;
}) {
  return (
    <Card variant="outlined">
      <CardContent>
        <Stack spacing={1.5}>
          <Typography
            component="h2"
            sx={{ fontFamily: serifStack, fontSize: { xs: 22, md: 26 }, m: 0 }}
          >
            Your career at a glance
          </Typography>
          <CareerSummary
            initialSummary={savedSummary}
            hasEvidence={hasEvidence}
          />
        </Stack>
      </CardContent>
    </Card>
  );
}
