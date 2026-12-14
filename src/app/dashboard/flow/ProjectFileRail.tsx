"use client";

import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { visuallyHidden } from "@mui/utils";
import { brand } from "@/theme-tokens";
import type {
  ProjectFileMarker,
  ProjectFileNode,
} from "@/lib/flow/project-presentation";

/** The glyph a marker draws (the focused file shows its number). */
const MARKER_GLYPH: Partial<Record<ProjectFileMarker, string>> = {
  done: "✓",
  failed: "!",
  skipped: "–",
};

/** Marker fill + text colours, all AA against the circle's own background. */
const MARKER_STYLE: Record<
  ProjectFileMarker,
  { bg: string; fg: string; border: string }
> = {
  done: { bg: brand.tag.green.fg, fg: "#fff", border: brand.tag.green.fg },
  current: { bg: "#c2561f", fg: "#fff", border: "#c2561f" },
  failed: { bg: brand.danger, fg: "#fff", border: brand.danger },
  skipped: { bg: brand.tag.gray.fg, fg: "#fff", border: brand.tag.gray.fg },
  pending: { bg: "transparent", fg: "#5f6675", border: brand.hairline },
};

function Marker({ node }: { node: ProjectFileNode }) {
  const style = MARKER_STYLE[node.marker];
  const glyph = MARKER_GLYPH[node.marker] ?? String(node.index);
  return (
    <Box
      aria-hidden="true"
      sx={{
        width: 28,
        height: 28,
        flexShrink: 0,
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 13,
        fontWeight: 700,
        lineHeight: 1,
        bgcolor: style.bg,
        color: style.fg,
        border: `2px solid ${style.border}`,
      }}
    >
      {glyph}
    </Box>
  );
}

/**
 * The project run's per-file progress list (card 61, AC2). A semantic ordered list — one `<li>` per
 * file, the focused file carrying `aria-current="step"` and a visually-hidden "<name>: <status>" so a
 * screen reader announces the whole project's position. Markers are decorative (`aria-hidden`); the
 * status word is the real text. The model comes from the pure, unit-tested `projectFileRail`.
 */
export default function ProjectFileRail({
  nodes,
}: {
  nodes: ProjectFileNode[];
}) {
  return (
    <Box
      component="ol"
      aria-label="Files in this project"
      sx={{ listStyle: "none", m: 0, p: 0 }}
    >
      {nodes.map((node) => (
        <Stack
          key={node.id}
          component="li"
          direction="row"
          spacing={1.5}
          aria-current={node.focused ? "step" : undefined}
          sx={{
            alignItems: "center",
            py: 1,
            borderBottom: `1px solid ${brand.hairline}`,
            "&:last-of-type": { borderBottom: "none" },
          }}
        >
          <Marker node={node} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography
              sx={{
                fontSize: 14,
                fontWeight: node.focused ? 700 : 500,
                color: node.focused ? "text.primary" : "text.secondary",
                wordBreak: "break-word",
              }}
            >
              {node.name}
            </Typography>
            <Box component="span" sx={visuallyHidden}>
              {node.name}: {node.caption}
            </Box>
          </Box>
          <Typography
            aria-hidden="true"
            sx={{
              fontSize: 12,
              fontWeight: 600,
              color: node.focused ? "#c2561f" : "text.secondary",
              flexShrink: 0,
            }}
          >
            {node.caption}
          </Typography>
        </Stack>
      ))}
    </Box>
  );
}
