import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { InvestigationItem } from "@/lib/investigations/types";

/** How many items the dashboard snapshot shows before linking to the full queue. */
export const TOP_INVESTIGATIONS_LIMIT = 3;

/**
 * Region 5 of the single-page Career Profile dashboard (ADR-0032): the top-investigations
 * snapshot. A thin, read-only view over the already-prioritised Investigation Queue — it shows
 * the highest-priority items (up to TOP_INVESTIGATIONS_LIMIT) and links to the full queue at
 * /dashboard/investigations. The full prioritisation and resolution surface stays untouched;
 * this is a glanceable "what's next" that keeps Investigations one click away even though it has
 * left the sidebar (ADR-0032). Empty state when nothing is outstanding (AC3). Display-only
 * Server Component; links pass `href` so the theme's LinkBehaviour wires Next navigation.
 */
export default function TopInvestigations({
  items,
  limit = TOP_INVESTIGATIONS_LIMIT,
}: {
  /** The full, already-prioritised queue; this component shows only the top `limit`. */
  items: InvestigationItem[];
  limit?: number;
}) {
  if (items.length === 0) {
    return (
      <Card variant="outlined" sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Nothing to investigate right now. When a file needs review, a claim
          lacks evidence, or documents disagree, it will appear here with a next
          step.
        </Typography>
      </Card>
    );
  }

  const top = items.slice(0, limit);
  const remaining = items.length - top.length;

  return (
    <Stack spacing={1.5}>
      <Stack
        component="ul"
        spacing={1.5}
        sx={{ listStyle: "none", m: 0, p: 0 }}
      >
        {top.map((item) => (
          <Card key={item.id} component="li" variant="outlined" sx={{ p: 2 }}>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              sx={{
                alignItems: { sm: "center" },
                justifyContent: "space-between",
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2" component="h3">
                  {item.title}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {item.subjectLabel}
                </Typography>
              </Box>
              <Button
                size="small"
                variant="outlined"
                href={item.action.href}
                sx={{
                  flexShrink: 0,
                  alignSelf: { xs: "flex-start", sm: "center" },
                }}
              >
                {item.action.label}
              </Button>
            </Stack>
          </Card>
        ))}
      </Stack>

      <Box>
        <Button size="small" variant="text" href="/dashboard/investigations">
          {remaining > 0
            ? `View all ${items.length} investigations →`
            : "Open the investigation queue →"}
        </Button>
      </Box>
    </Stack>
  );
}
