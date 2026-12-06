import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { RoleCoverage } from "@/lib/evidence-health/types";

/**
 * Region 4 of the single-page Career Profile dashboard (ADR-0032): target-role coverage.
 *
 * Extracted from the former EvidenceHealthSection so coverage stands as its own right-rail
 * region. Each row shows how many of a role's requirements the user's evidence backs, with a
 * progress bar. A role that has not been assessed yet (assessed === 0) shows a "not checked"
 * line and NO bar, so there is never a 0/0 bar (AC3). With no target roles at all, the whole
 * region shows a single empty state with a next step (AC3). Display-only Server Component; links
 * pass `href` so the theme's LinkBehaviour wires Next navigation.
 */
export default function RoleCoverageList({
  roleCoverage,
}: {
  roleCoverage: RoleCoverage[];
}) {
  if (roleCoverage.length === 0) {
    return (
      <Card variant="outlined" sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary" gutterBottom>
          No target roles yet. Add one by pasting a job description to see which
          requirements your evidence can support.
        </Typography>
        <Button
          href="/dashboard/target-roles/new"
          variant="contained"
          size="small"
        >
          Add a target role
        </Button>
      </Card>
    );
  }

  return (
    <Stack component="ul" spacing={1.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
      {roleCoverage.map((role) => (
        <Box component="li" key={role.roleId}>
          <RoleCoverageRow role={role} />
        </Box>
      ))}
    </Stack>
  );
}

function coverageLine(role: RoleCoverage): string {
  if (role.assessed === 0) {
    return "Not checked yet — run a gap check to see coverage.";
  }
  return `${role.supported} of ${role.total} requirement${
    role.total === 1 ? "" : "s"
  } backed by your evidence.`;
}

function RoleCoverageRow({ role }: { role: RoleCoverage }) {
  // Only draw a bar once the role has been assessed; otherwise there is no honest ratio and a
  // 0/0 bar would mislead (AC3). Guard the denominator so the percentage is always finite.
  const showBar = role.assessed > 0 && role.total > 0;
  const percent = showBar ? Math.round((role.supported / role.total) * 100) : 0;

  return (
    <Card variant="outlined" sx={{ p: 2 }}>
      <Stack spacing={1.25}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" component="h3">
              {role.title}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {coverageLine(role)}
            </Typography>
          </Box>
          <Button
            size="small"
            variant="outlined"
            href={role.href}
            sx={{
              flexShrink: 0,
              alignSelf: { xs: "flex-start", sm: "center" },
            }}
          >
            {role.assessed === 0 ? "Run gap check" : "View gap check"}
          </Button>
        </Stack>

        {showBar ? (
          <LinearProgress
            variant="determinate"
            value={percent}
            aria-label={`${role.title}: ${role.supported} of ${role.total} requirements backed by your evidence`}
            sx={{ height: 8, borderRadius: 1 }}
          />
        ) : null}
      </Stack>
    </Card>
  );
}
