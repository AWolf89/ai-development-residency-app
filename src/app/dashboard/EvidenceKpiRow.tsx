import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { serifStack, brand } from "@/theme-tokens";
import type { HealthIndicator } from "@/lib/evidence-health/types";

/**
 * Region 2 of the single-page Career Profile dashboard (ADR-0032): the evidence-health KPI row.
 *
 * Extracted from the former EvidenceHealthSection so the four fixed indicators stand as their
 * own region in the dashboard grid, separate from target-role coverage (which is now its own
 * right-rail region). The "Outstanding investigations" indicator keeps its deep-link to
 * /dashboard/investigations — the only way Investigations is reached now that it has left the
 * sidebar (ADR-0032, AC4). Display-only Server Component: it renders already-computed
 * indicators. Links pass `href` so the theme's LinkBehaviour wires Next navigation (never
 * component={NextLink} from a Server Component).
 */
export default function EvidenceKpiRow({
  indicators,
}: {
  indicators: HealthIndicator[];
}) {
  return (
    <Box
      sx={{
        display: "grid",
        // Uniform tiles at every width: 1 col on phones, a 2×2 grid on small tablets,
        // 4 across on wide screens. An explicit grid avoids the flex-wrap "3 + 1 stretched"
        // row at in-between widths.
        gridTemplateColumns: {
          xs: "1fr",
          sm: "repeat(2, 1fr)",
          lg: "repeat(4, 1fr)",
        },
        gap: 2,
        alignItems: "stretch",
      }}
    >
      {indicators.map((indicator) => (
        <Card
          key={indicator.key}
          variant="outlined"
          sx={{ borderLeft: `4px solid ${brand.tag[indicator.tone].fg}` }}
        >
          <CardContent>
            <Stack sx={{ height: "100%" }} spacing={1}>
              <Typography
                component="p"
                sx={{
                  fontFamily: serifStack,
                  fontSize: 40,
                  lineHeight: 1.1,
                  color: brand.tag[indicator.tone].fg,
                }}
              >
                {indicator.count}
              </Typography>
              <Typography variant="subtitle2" component="h3">
                {indicator.label}
              </Typography>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ flexGrow: 1 }}
              >
                {indicator.detail}
              </Typography>
              <Box>
                <Button
                  size="small"
                  variant="text"
                  href={indicator.action.href}
                >
                  {indicator.action.label} →
                </Button>
              </Box>
            </Stack>
          </CardContent>
        </Card>
      ))}
    </Box>
  );
}
