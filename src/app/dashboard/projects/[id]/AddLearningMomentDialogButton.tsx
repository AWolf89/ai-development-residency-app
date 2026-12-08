"use client";

import { useState } from "react";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import CaptureForm, {
  type FileOption,
  type RoleOption,
} from "@/app/dashboard/learning-moments/CaptureForm";
import { brand } from "@/theme-tokens";

/**
 * In-section "+ Add" control for the project authoring workspace (card 38 / ADR-0034).
 *
 * A quiet text-tier button that opens the EXISTING learning-moment capture form in a
 * dialog, pre-scoped to this project (the project's id flows in as the form's
 * `project_id`). It composes an existing entry point — it adds no create or validation
 * logic, and never writes directly: the embedded form owns the Server Action and its
 * client validation, so cancelling this dialog writes nothing (HITL gate preserved).
 */
export default function AddLearningMomentDialogButton({
  projectId,
  files,
  roles,
}: {
  projectId: string;
  files: FileOption[];
  roles: RoleOption[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="text"
        onClick={() => setOpen(true)}
        sx={{
          color: brand.accentText,
          fontWeight: 600,
          alignSelf: "flex-start",
        }}
      >
        + Add learning moment
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        aria-label="Add learning moment"
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>Add learning moment</DialogTitle>
        <DialogContent>
          <CaptureForm
            files={files}
            roles={roles}
            projects={[]}
            initialProjectId={projectId}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
