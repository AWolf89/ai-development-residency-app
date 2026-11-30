"use client";

import Accordion from "@mui/material/Accordion";
import AccordionSummary from "@mui/material/AccordionSummary";
import AccordionDetails from "@mui/material/AccordionDetails";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type {
  RoleOverviewSections,
  RoleOverviewItem,
} from "@/lib/target-roles/overview";

const SECTION_LABELS: { key: keyof RoleOverviewSections; label: string }[] = [
  { key: "duties", label: "Duties" },
  { key: "activities", label: "Activities" },
  { key: "skills", label: "Skills" },
  { key: "deliverables", label: "Deliverables" },
  { key: "milestones", label: "Milestones" },
];

/**
 * Collapsible read-only sections of a role's framework detail. Each non-empty
 * section is an accordion; the first one starts expanded. Pure presentation —
 * the data is assembled server-side by buildFrameworkOverview.
 */
export default function OverviewSections({
  sections,
}: {
  sections: RoleOverviewSections;
}) {
  const nonEmpty = SECTION_LABELS.filter(({ key }) => sections[key].length > 0);

  return (
    <Box>
      {nonEmpty.map(({ key, label }, index) => (
        <Accordion key={key} defaultExpanded={index === 0} disableGutters>
          <AccordionSummary
            expandIcon={<Box aria-hidden>▾</Box>}
            aria-controls={`section-${key}-content`}
            id={`section-${key}-header`}
          >
            <Typography component="h2" variant="subtitle1">
              {label}{" "}
              <Typography
                component="span"
                variant="body2"
                color="text.secondary"
              >
                ({sections[key].length})
              </Typography>
            </Typography>
          </AccordionSummary>
          <AccordionDetails id={`section-${key}-content`}>
            <Stack
              component="ul"
              spacing={1.5}
              sx={{ listStyle: "none", m: 0, p: 0 }}
            >
              {sections[key].map((item: RoleOverviewItem) => (
                <Box component="li" key={item.name}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {item.name}
                  </Typography>
                  {item.description ? (
                    <Typography variant="body2" color="text.secondary">
                      {item.description}
                    </Typography>
                  ) : null}
                </Box>
              ))}
            </Stack>
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  );
}
