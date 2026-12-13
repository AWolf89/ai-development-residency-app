"use client";

import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";

/**
 * The everyday actions on the project detail header (ADR-0034). Deleting is NOT here:
 * it is a destructive action and now lives on the Edit route (`DeleteProjectSection`),
 * so it is never one click from the routine actions. Analyze / in-section Add actions
 * (cards 37 / 38) slot in alongside Edit; this component owns the Edit affordance.
 */
export default function ProjectActions({ projectId }: { projectId: string }) {
  return (
    <Stack direction="row" spacing={1.5}>
      <Button variant="outlined" href={`/dashboard/projects/${projectId}/edit`}>
        Edit
      </Button>
    </Stack>
  );
}
