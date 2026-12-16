"use client";

import { useMemo, useState } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import StatusChip from "@/components/StatusChip";
import { brand } from "@/theme-tokens";
import {
  buildFacetTabs,
  filterClaims,
  statusDisplay,
  type CompetenciesByClaim,
  type Facet,
} from "@/lib/claims/presentation";
import { buildClaimsPreview } from "@/lib/claims/preview";
import { buildSkillUrl } from "@/lib/demonstrated-skills/skill-filter-url";
import type { Claim } from "@/lib/claims/types";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString();
}

/**
 * One claim card. The whole card is a link to the claim's decision record (ADR-0033): the
 * record page is the single home for the claim's full history and "used in". Navigation goes
 * through the theme's `LinkBehaviour` (so it is Next client-side and keyboard-reachable).
 *
 * Each skill the claim proves (ADR-0020 file "skills" tags, derived server-side) shows as a chip
 * in a footer **outside** the `CardActionArea` — build order 53. The whole card is already a link,
 * so a chip may not be a nested interactive descendant of it (AC4); the footer sits adjacent to the
 * link instead. Each chip is a toggle button with `aria-pressed` reflecting whether it is the active
 * filter: clicking sets `?skill=` (combining with the facet), clicking the active skill clears it.
 */
function ClaimCard({
  claim,
  skills,
  activeSkill,
  onToggleSkill,
}: {
  claim: Claim;
  skills: string[];
  activeSkill: string | null;
  onToggleSkill: (skill: string) => void;
}) {
  const status = statusDisplay(claim.status);
  return (
    <Card
      variant="outlined"
      sx={{ borderLeft: `4px solid ${brand.tag[status.tone].fg}` }}
    >
      <CardActionArea
        href={`/dashboard/decision-records/${claim.id}`}
        aria-label={`Open the record for ${claim.title}`}
      >
        <CardContent>
          <Stack
            direction="row"
            sx={{
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 1,
            }}
          >
            <Typography sx={{ fontWeight: 600, fontSize: 16 }}>
              {claim.title}
            </Typography>
            <StatusChip label={status.label} tone={status.tone} />
          </Stack>
          {claim.decision ? (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {claim.decision}
            </Typography>
          ) : null}
          <Typography variant="caption" color="text.secondary">
            {claim.sourceCount} source{claim.sourceCount === 1 ? "" : "s"} ·
            saved {formatDate(claim.createdAt)}
          </Typography>
        </CardContent>
      </CardActionArea>

      {/* Skill chips live OUTSIDE the CardActionArea link (AC4): nested interactive controls
          inside an <a> are invalid and unreachable. A claim with no skill tags shows no footer
          and still links to its record (AC3). */}
      {skills.length > 0 ? (
        <Box
          sx={{
            px: 2,
            pb: 1.5,
            display: "flex",
            flexWrap: "wrap",
            gap: 0.75,
          }}
          role="group"
          aria-label={`Skills demonstrated by ${claim.title}`}
        >
          {skills.map((skill) => {
            const active = skill === activeSkill;
            return (
              <Chip
                key={skill}
                size="small"
                label={skill}
                color={active ? "primary" : "default"}
                variant={active ? "filled" : "outlined"}
                aria-pressed={active}
                aria-label={`Filter claims by ${skill}${active ? " (filtering)" : ""}`}
                onClick={() => onToggleSkill(skill)}
              />
            );
          })}
        </Box>
      ) : null}
    </Card>
  );
}

/**
 * The claims panel (ADR-0015 data model, ADR-0033 presentation): facet tabs filter a single
 * column of claim cards; each card links to its decision record (the record page is the single
 * home for history and "used in", so there is no inline side panel — ADR-0033). The list is a
 * short preview (`buildClaimsPreview`) with a "See all" control and a "+ N more claims —
 * <titles>" footer, so the panel stays scannable.
 *
 * When a skill tag in the summary band is active (build order 47), the server has already
 * narrowed `claims` to that skill's supporting evidence, so the competency facet and the skill
 * filter combine. This component shows the active skill as a clearable banner and announces the
 * visible count through a live region when either filter changes. All data is assembled
 * server-side and passed in; this component only manages the active facet, the clearable skill
 * banner, and the expanded/collapsed preview (per-viewer UI state).
 */
export default function ClaimsBrowser({
  claims,
  activeSkill = null,
  skillsByClaim = {},
  competenciesByClaim = {},
}: {
  claims: Claim[];
  activeSkill?: string | null;
  /** The skills each claim proves, keyed by `claim.id` (build order 53). Derived server-side. */
  skillsByClaim?: Record<string, string[]>;
  /**
   * The competencies each claim demonstrates, keyed by `claim.id` (ADR-0037). Derived server-side
   * from the claim's grounded skill tags; drives the facet tabs and filtering. A claim absent from
   * this map (or with `[]`) has no derived competency and falls under "Unfiled".
   */
  competenciesByClaim?: CompetenciesByClaim;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [facet, setFacet] = useState<Facet>("all");
  const [expanded, setExpanded] = useState(false);

  const tabs = useMemo(
    () => buildFacetTabs(claims, competenciesByClaim),
    [claims, competenciesByClaim]
  );
  const visible = useMemo(
    () => filterClaims(claims, facet, competenciesByClaim),
    [claims, facet, competenciesByClaim]
  );
  const preview = useMemo(() => buildClaimsPreview(visible), [visible]);
  const shown = expanded ? visible : preview.shown;

  // One definition of the skill filter for both the banner and the per-card chips: the same
  // `?skill=` param the summary-band tags use, so all three stay in sync and combine with the facet.
  function setSkill(skill: string | null) {
    router.replace(buildSkillUrl(pathname, searchParams.toString(), skill), {
      scroll: false,
    });
  }

  function clearSkill() {
    setSkill(null);
  }

  // Clicking a chip applies its skill; clicking the already-active skill's chip clears the filter.
  function toggleSkill(skill: string) {
    setSkill(skill === activeSkill ? null : skill);
  }

  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      {activeSkill !== null ? (
        <Chip
          color="primary"
          variant="outlined"
          label={`Filtering by skill: ${activeSkill}`}
          onDelete={clearSkill}
          sx={{ alignSelf: "flex-start", maxWidth: "100%" }}
        />
      ) : null}

      <Tabs
        value={facet}
        onChange={(_, value: Facet) => {
          setFacet(value);
          setExpanded(false);
        }}
        variant="scrollable"
        scrollButtons="auto"
        aria-label="Filter claims by facet"
      >
        {tabs.map((tab) => (
          <Tab
            key={tab.key}
            value={tab.key}
            label={`${tab.label} (${tab.count})`}
          />
        ))}
      </Tabs>

      {visible.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          No claims filed under this facet yet.
        </Typography>
      ) : (
        <>
          <Typography
            role="status"
            aria-live="polite"
            variant="caption"
            color="text.secondary"
          >
            Showing {shown.length} of {visible.length} claim
            {visible.length === 1 ? "" : "s"}
            {activeSkill !== null ? ` for ${activeSkill}` : ""}
          </Typography>

          <Stack
            component="ul"
            spacing={1.5}
            sx={{ listStyle: "none", m: 0, p: 0 }}
          >
            {shown.map((claim) => (
              <Box component="li" key={claim.id}>
                <ClaimCard
                  claim={claim}
                  skills={skillsByClaim[claim.id] ?? []}
                  activeSkill={activeSkill}
                  onToggleSkill={toggleSkill}
                />
              </Box>
            ))}
          </Stack>

          {preview.hiddenCount > 0 ? (
            <Box>
              {expanded ? (
                <Button
                  variant="text"
                  size="small"
                  onClick={() => setExpanded(false)}
                >
                  Show fewer
                </Button>
              ) : (
                <Stack spacing={0.5}>
                  <Button
                    variant="text"
                    size="small"
                    onClick={() => setExpanded(true)}
                    sx={{ alignSelf: "flex-start" }}
                  >
                    See all {visible.length} claims →
                  </Button>
                  <Typography variant="caption" color="text.secondary">
                    + {preview.hiddenCount} more claim
                    {preview.hiddenCount === 1 ? "" : "s"}
                    {preview.hiddenLabel ? ` — ${preview.hiddenLabel}` : ""}
                  </Typography>
                </Stack>
              )}
            </Box>
          ) : null}
        </>
      )}
    </Stack>
  );
}
