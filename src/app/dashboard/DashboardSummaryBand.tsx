import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { serifStack } from "@/theme-tokens";

/**
 * Region 1 of the single-page Career Profile dashboard (ADR-0032): the summary band.
 *
 * This is the SHELL/SCAFFOLD only. The rich content of the band — the written career summary,
 * top demonstrated skills, and differentiators — is delivered by three later cards; this
 * component lays out the labelled region, shows the one-line evidence summary, and renders a
 * clear empty state (AC3) so an empty profile never looks broken. Display-only Server
 * Component (no "use client"): it renders markup and reads design tokens only.
 */
export default function DashboardSummaryBand({
  summaryLine,
  hasClaims,
}: {
  /** The one-line evidence summary (e.g. "3 claims · 2 well-supported"). */
  summaryLine: string;
  /** Whether the user has any claims yet — drives the empty state (AC3). */
  hasClaims: boolean;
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

          {hasClaims ? (
            <Typography variant="body1" color="text.secondary">
              {summaryLine}
            </Typography>
          ) : (
            <Box>
              <Typography variant="body1" color="text.secondary" gutterBottom>
                Your profile is empty. Add your first decision record — from an
                interview, an uploaded artifact, or your own recollection — and
                your summary, skills, and standing build up here.
              </Typography>
              <Button
                href="/dashboard/decision-records/new"
                variant="contained"
              >
                Add your first record
              </Button>
            </Box>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
