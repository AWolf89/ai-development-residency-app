"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { deleteProjectAction } from "@/lib/projects/actions";

/**
 * Destructive "Delete project" zone (ADR-0034, card 40). Lives on the Edit route, not
 * the detail header, so deleting is never one click from the everyday Analyze / Add /
 * Edit actions. Deleting only *detaches* the project's files, records, and moments —
 * they remain, unassigned — which the confirm dialog states. The HITL gate is explicit:
 * the side effect runs only after the user confirms.
 */
export default function DeleteProjectSection({
  projectId,
}: {
  projectId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmDelete() {
    setDeleting(true);
    setError(null);
    const result = await deleteProjectAction(projectId);
    if (result.error) {
      setError(result.error);
      setDeleting(false);
      return;
    }
    router.push("/dashboard/projects");
    router.refresh();
  }

  return (
    <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
      <Typography
        component="h2"
        sx={{
          textTransform: "uppercase",
          letterSpacing: 0.6,
          fontSize: 12,
          fontWeight: 700,
          color: "text.secondary",
        }}
      >
        Danger zone
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Deleting removes the project. Your files, decision records, and learning
        moments are kept — they are just unassigned from it.
      </Typography>
      <Button color="error" variant="outlined" onClick={() => setOpen(true)}>
        Delete project
      </Button>

      <Dialog
        open={open}
        onClose={() => (deleting ? null : setOpen(false))}
        aria-labelledby="delete-project-title"
      >
        <DialogTitle id="delete-project-title">
          Delete this project?
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            The project will be removed. Your files, decision records, and
            learning moments are <strong>not</strong> deleted — they are just
            unassigned from this project.
          </DialogContentText>
          {error ? (
            <Alert severity="error" role="alert" sx={{ mt: 2 }}>
              {error}
            </Alert>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={deleting}>
            Cancel
          </Button>
          <Button onClick={confirmDelete} color="error" disabled={deleting}>
            {deleting ? "Deleting…" : "Delete"}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
