"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import ProjectForm from "./ProjectForm";

/**
 * "New project" entry point (card build 35): a button that opens the create form in
 * a dialog, replacing the always-visible bottom form. MUI Dialog provides the focus
 * trap, ESC-to-close, and focus return to the trigger (AC4). On a successful create
 * the form calls back here to close the dialog and refresh the list (AC2). The
 * server action and its validation are unchanged (AC3); double-submit is blocked by
 * the form's own pending-disabled button (AC5).
 */
export default function NewProjectButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  function handleCreated() {
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="contained" onClick={() => setOpen(true)}>
        New project
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        aria-labelledby="new-project-title"
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle id="new-project-title">New project</DialogTitle>
        <DialogContent>
          <ProjectForm onCreated={handleCreated} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
