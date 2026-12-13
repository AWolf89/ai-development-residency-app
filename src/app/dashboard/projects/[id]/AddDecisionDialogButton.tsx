"use client";

import { useState } from "react";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import DecisionRecordForm from "@/app/dashboard/decision-records/DecisionRecordForm";
import type { UserFile } from "@/lib/decision-records/queries";
import type { ProjectOption } from "@/components/ProjectPicker";
import { brand } from "@/theme-tokens";

/**
 * In-section "+ Add" control for the project authoring workspace (card 38 / ADR-0034).
 *
 * A quiet text-tier button that opens the EXISTING decision-record create form in a
 * dialog, pre-scoped to this project (the project's id flows in as the form's
 * `project_id`). It composes an existing entry point — it adds no create or validation
 * logic, and never writes directly: the embedded form owns the Server Action and its
 * two-step Review → Confirm HITL gate, so cancelling this dialog writes nothing.
 *
 * A claim is a projection over a decision record (ADR-0015), so there is no separate
 * claim write path: the Claims section reuses this same control with label "+ Add claim".
 */
export default function AddDecisionDialogButton({
  label,
  projectId,
  files,
  projects,
}: {
  /** The control's text, e.g. "+ Add decision" or "+ Add claim". */
  label: string;
  projectId: string;
  files: UserFile[];
  projects: ProjectOption[];
}) {
  const [open, setOpen] = useState(false);
  // "+ Add decision" -> "Add decision" for the dialog heading.
  const heading = label.replace(/^\+\s*/, "");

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
        {label}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        aria-label={heading}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>{heading}</DialogTitle>
        <DialogContent>
          <DecisionRecordForm
            files={files}
            projects={projects}
            initialValues={{ projectId }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
