"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { verdictToCategory, evidenceCell } from "@/lib/gap/presentation";
import type { ProjectMap, ProjectGapRow } from "@/lib/flow/project-map";
import StatusChip from "@/components/StatusChip";
import InvestigationsView from "@/app/dashboard/investigations/InvestigationsView";
import { serifStack, brand } from "@/theme-tokens";

/**
 * The terminal PROJECT MAP (card 62, ADR-0035, ADR-0024). When a project run completes, this renders
 * the whole-project "what to do next" across every file: the four-category Gap Check (what the
 * evidence demonstrates) and the project-scoped Investigation Queue (what to chase next). Display-only
 * — all scoping happened in the pure selectors / server query — so it adds no reasoning and no save
 * (AC1/AC2/AC4). Links pass `href` so the theme's LinkBehaviour wires Next navigation.
 */

const PANEL_CARD_SX = {
  borderColor: brand.hairline,
  bgcolor: "#fff",
} as const;

const PRIMARY_SX = {
  bgcolor: "#c2561f",
  "&:hover": { bgcolor: "#a84716" },
} as const;

const TH_SX = {
  textTransform: "uppercase",
  letterSpacing: 0.6,
  fontSize: 12,
  fontWeight: 600,
  color: "text.secondary",
  borderBottom: `1px solid ${brand.hairline}`,
} as const;

function Tile({
  count,
  label,
  color,
}: {
  count: number;
  label: string;
  color: string;
}) {
  return (
    <Card variant="outlined" sx={{ flex: 1, minWidth: 160 }}>
      <CardContent>
        <Typography
          component="p"
          sx={{ fontFamily: serifStack, fontSize: 36, lineHeight: 1.1, color }}
        >
          {count}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {label}
        </Typography>
      </CardContent>
    </Card>
  );
}

/** The "evidence or next step" cell for one assessed requirement (mirrors the Gap Check page). */
function EvidenceCellView({ row }: { row: ProjectGapRow }) {
  if (row.verdict === null) {
    return (
      <Typography variant="body2" color="text.secondary" component="span">
        —
      </Typography>
    );
  }
  const cell = evidenceCell({
    verdict: row.verdict,
    citations: row.citations,
    rationale: row.rationale,
  });
  if (cell.kind === "next_step") {
    return cell.href ? (
      <Link href={cell.href} sx={{ color: brand.accentText, fontWeight: 500 }}>
        {cell.text} →
      </Link>
    ) : (
      <Typography variant="body2" color="text.secondary" component="span">
        {cell.text}
      </Typography>
    );
  }
  return (
    <Typography
      variant="body2"
      color={cell.kind === "none" ? "text.secondary" : "text.primary"}
      component="span"
    >
      {cell.text}
    </Typography>
  );
}

function GapCheckSection({ gap }: { gap: ProjectMap["gap"] }) {
  // No target role yet: the Gap Check needs requirements to compare against, so nudge the user to add
  // one rather than showing an empty, misleading all-clear.
  if (!gap) {
    return (
      <Card variant="outlined" sx={PANEL_CARD_SX}>
        <CardContent>
          <Stack spacing={1.5}>
            <Typography variant="h6" component="h2">
              Gap check
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Add a target role to see how this project&apos;s evidence measures
              up against a job&apos;s requirements.
            </Typography>
            <Box>
              <Button href="/dashboard/target-roles/new" variant="outlined">
                Add a target role
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  const hasAssessments = gap.assessedCount > 0;

  return (
    <Card variant="outlined" sx={PANEL_CARD_SX}>
      <CardContent>
        <Stack spacing={2}>
          <Box>
            <Typography variant="h6" component="h2">
              Gap check
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Where your evidence stands against {gap.roleTitle}, across every
              file in this project.
            </Typography>
          </Box>

          {hasAssessments ? (
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              sx={{ alignItems: "stretch" }}
            >
              <Tile
                count={gap.summary.demonstrated}
                label="Demonstrated"
                color={brand.tag.green.fg}
              />
              <Tile
                count={gap.summary.partiallyDemonstrated}
                label="Partially demonstrated"
                color={brand.tag.blue.fg}
              />
              <Tile
                count={gap.summary.unverified}
                label="Unverified — worth investigating"
                color={brand.tag.orange.fg}
              />
              <Tile
                count={gap.summary.development}
                label="Development opportunities"
                color={brand.tag.gray.fg}
              />
            </Stack>
          ) : null}

          <Typography variant="body2" color="text.secondary">
            {hasAssessments
              ? `${gap.assessedCount} of ${gap.requirementCount} requirement${
                  gap.requirementCount === 1 ? "" : "s"
                } checked.`
              : "Not checked yet. Run a gap check on this role to classify each requirement against your evidence."}
          </Typography>

          {gap.rows.length > 0 ? (
            <TableContainer
              component={Box}
              sx={{
                border: `1px solid ${brand.hairline}`,
                borderRadius: 2,
                bgcolor: "#fff",
              }}
            >
              <Table aria-label="Requirements and their gap status for this project">
                <TableHead>
                  <TableRow>
                    <TableCell sx={TH_SX}>Requirement</TableCell>
                    <TableCell sx={TH_SX}>Status</TableCell>
                    <TableCell sx={TH_SX}>Evidence or next step</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {gap.rows.map((row) => (
                    <TableRow key={row.requirementId}>
                      <TableCell
                        sx={{ fontWeight: 600, borderColor: brand.hairline }}
                      >
                        {row.requirementText}
                      </TableCell>
                      <TableCell sx={{ borderColor: brand.hairline }}>
                        {row.verdict ? (
                          <StatusChip
                            label={verdictToCategory(row.verdict).label}
                            tone={verdictToCategory(row.verdict).tone}
                          />
                        ) : (
                          <Typography
                            variant="body2"
                            color="text.secondary"
                            component="span"
                          >
                            Not checked
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ borderColor: brand.hairline }}>
                        <EvidenceCellView row={row} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
}

export default function ProjectMapPanel({
  map,
  projectId,
  projectName,
}: {
  map: ProjectMap;
  projectId: string;
  projectName: string;
}) {
  const items = map.queue;
  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="body2" color="text.secondary">
          You&apos;ve finished building evidence for {projectName}. Here&apos;s
          what it demonstrates and what&apos;s still worth chasing — across all
          its files.
        </Typography>
      </Box>

      <GapCheckSection gap={map.gap} />

      <Card variant="outlined" sx={PANEL_CARD_SX}>
        <CardContent>
          <Stack spacing={2}>
            <Stack
              direction="row"
              spacing={1.5}
              sx={{ alignItems: "center", flexWrap: "wrap" }}
            >
              <Typography variant="h6" component="h2">
                Investigation queue
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {items.length} item{items.length === 1 ? "" : "s"} for this
                project
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              What to investigate next across {projectName}, highest-impact
              first.
            </Typography>
            <InvestigationsView items={items} />
          </Stack>
        </CardContent>
      </Card>

      <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap" }}>
        {map.gap ? (
          <Button
            variant="contained"
            href={`/dashboard/gap-check?role=${map.gap.roleId}`}
            sx={PRIMARY_SX}
          >
            Open the full gap check
          </Button>
        ) : null}
        <Button variant="outlined" href="/dashboard/investigations">
          Open the full queue
        </Button>
        <Button variant="outlined" href={`/dashboard/projects/${projectId}`}>
          Back to {projectName}
        </Button>
      </Stack>
    </Stack>
  );
}
