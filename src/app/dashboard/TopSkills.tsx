"use client";

import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { buildSkillUrl } from "@/lib/demonstrated-skills/skill-filter-url";
import type { DemonstratedSkill } from "@/lib/demonstrated-skills/types";

const HEADING_SX = {
  textTransform: "uppercase",
  letterSpacing: 0.8,
  fontSize: 12,
  fontWeight: 700,
} as const;

/**
 * Top Demonstrated Skills (build order 47): a cluster of skill tags in the summary band, ranked
 * by how many claims back each (derived in `deriveDemonstratedSkills`). Clicking a tag sets the
 * `?skill=` filter so the server narrows the claims list to that skill's supporting evidence;
 * clicking the active tag (or its ✕) clears it. Every tag is a real toggle button with
 * `aria-pressed`, so the pressed state is announced. Skills with no backing evidence are never
 * shown as tags (they can't be derived); when nothing is tagged yet, a single ghost "add from
 * evidence" affordance stands in — never an empty filter (AC3).
 */
export default function TopSkills({
  skills,
  activeSkill,
}: {
  skills: DemonstratedSkill[];
  activeSkill: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function setSkill(name: string | null) {
    router.replace(buildSkillUrl(pathname, searchParams.toString(), name), {
      scroll: false,
    });
  }

  return (
    <Stack spacing={1}>
      <Typography component="h3" sx={HEADING_SX}>
        Top demonstrated skills
      </Typography>

      {skills.length === 0 ? (
        // AC3 — nothing backed yet: a ghost affordance, never an empty/zero filter.
        <Typography variant="body2" color="text.secondary">
          The skills your evidence backs show here as you add and tag records.{" "}
          <Link href="/dashboard/files">Add from evidence</Link>.
        </Typography>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary">
            Click a skill to see the claims that prove it.
          </Typography>
          <Box
            sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}
            role="group"
            aria-label="Demonstrated skills"
          >
            {skills.map((skill) => {
              const active = skill.name === activeSkill;
              return (
                <Chip
                  key={skill.name}
                  label={skill.name}
                  color={active ? "primary" : "default"}
                  variant={active ? "filled" : "outlined"}
                  aria-pressed={active}
                  aria-label={`${skill.name}, ${skill.backingClaimCount} ${
                    skill.backingClaimCount === 1 ? "claim" : "claims"
                  }${active ? " (filtering)" : ""}`}
                  onClick={() => setSkill(active ? null : skill.name)}
                  onDelete={active ? () => setSkill(null) : undefined}
                />
              );
            })}
          </Box>
        </>
      )}
    </Stack>
  );
}
