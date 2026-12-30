import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type {
  InvestigationItem,
  InvestigationKind,
} from "@/lib/investigations/types";

type ChipSpec = { label: string; color: "warning" | "info" | "default" };

const KIND_CHIP: Record<InvestigationKind, ChipSpec> = {
  document_conflict: { label: "Conflict", color: "warning" },
  overclaim_flag: { label: "Overclaim", color: "warning" },
  unsupported_claim: { label: "No evidence", color: "default" },
  unverified_requirement: { label: "Unverified", color: "default" },
  missing_info: { label: "Missing info", color: "default" },
  link_suggestion: { label: "Overlap", color: "info" },
  unreviewed_file: { label: "Needs review", color: "default" },
  unfinished_interview: { label: "Unfinished", color: "default" },
};

/**
 * Presentation for the Investigation Queue (MVP 2 Phase 3). Display-only Server Component: it
 * renders the already-prioritised items as cards, each with its kind, what's unknown, why it
 * matters, the affected subject, and one next-action deep-link. An empty queue shows an honest
 * empty state and invents nothing (AC4). Links pass `href` so the theme's LinkBehaviour wires
 * Next navigation (never component={NextLink} from a Server Component).
 *
 * By default the queue is shown grouped (F9): unverified requirements fold under their target role
 * so one pasted JD reads as a single entry, not a dozen-plus lines. A link toggles to the fully
 * itemised "see all" view (and back) via `?all=1`, surfaced only when grouping actually collapses
 * something (flatCount > groupedCount).
 */
export default function InvestigationsView({
  items,
  showAll = false,
  groupedCount = items.length,
  flatCount = items.length,
}: {
  items: InvestigationItem[];
  /** True when the fully-itemised "see all" list is shown; false for the grouped default. */
  showAll?: boolean;
  /** Entry count of the grouped view, for the toggle labels and the decision to show the toggle. */
  groupedCount?: number;
  /** Entry count of the flat, fully-itemised view. */
  flatCount?: number;
}) {
  // Only offer the toggle when the two views actually differ — otherwise grouping is a no-op.
  const canToggle = flatCount > groupedCount;

  if (items.length === 0) {
    return (
      <Card variant="outlined" sx={{ p: 3 }}>
        <Typography variant="h6" component="p" gutterBottom>
          Nothing to investigate right now
        </Typography>
        <Typography variant="body2" color="text.secondary">
          When a file needs review, a claim lacks evidence, documents disagree,
          or an interview is left unfinished, it will appear here with a next
          step.
        </Typography>
      </Card>
    );
  }

  return (
    <Stack spacing={1.5}>
      {canToggle ? (
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: "baseline", justifyContent: "space-between" }}
        >
          <Typography variant="body2" color="text.secondary">
            {showAll
              ? `Showing all ${flatCount} items.`
              : `Grouped into ${groupedCount} ${groupedCount === 1 ? "entry" : "entries"} — related requirements are folded by role.`}
          </Typography>
          <Button
            size="small"
            variant="text"
            href={
              showAll
                ? "/dashboard/investigations"
                : "/dashboard/investigations?all=1"
            }
          >
            {showAll ? "Show grouped" : `See all ${flatCount} →`}
          </Button>
        </Stack>
      ) : null}

      <Stack
        spacing={1.5}
        component="ul"
        sx={{ listStyle: "none", m: 0, p: 0 }}
      >
        {items.map((item) => {
          const chip = KIND_CHIP[item.kind];
          const groupCount = item.groupCount ?? 1;
          return (
            <Card key={item.id} variant="outlined" component="li" sx={{ p: 2 }}>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={1.5}
                sx={{
                  alignItems: { sm: "center" },
                  justifyContent: "space-between",
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: "center", mb: 0.5, flexWrap: "wrap" }}
                  >
                    <Chip size="small" label={chip.label} color={chip.color} />
                    {groupCount > 1 ? (
                      <Chip
                        size="small"
                        variant="outlined"
                        label={`${groupCount} requirements`}
                      />
                    ) : null}
                    <Typography variant="subtitle2" component="h2">
                      {item.title}
                    </Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    {item.detail}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {item.subjectLabel}
                  </Typography>
                </Box>
                <Button
                  variant="outlined"
                  size="small"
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
          );
        })}
      </Stack>
    </Stack>
  );
}
