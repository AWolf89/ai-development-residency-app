"use client";

import { useEffect } from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import TextField from "@mui/material/TextField";
import { updateDisplayName } from "@/lib/profile/actions";
import { DISPLAY_NAME_MAX_LENGTH } from "@/lib/profile/identity";

/**
 * The profile's Edit-name dialog (build order 40). A name is identity shown
 * read-only in the account menu; this is the explicit, on-demand way to change
 * it — never an always-on field. MUI's Dialog gives the focus trap, Escape to
 * close, and focus return to the trigger. The field is pre-filled with the
 * current name so a Google user (who never typed one at sign-up) can confirm and
 * save the name their account already carries.
 *
 * The component is a logic-free boundary: it owns only the form wiring and
 * closes-on-success. Validation and the write live behind `updateDisplayName`.
 */
export default function EditNameDialog({
  open,
  onClose,
  currentName,
}: {
  open: boolean;
  onClose: () => void;
  currentName: string;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    updateDisplayName,
    undefined
  );

  // On a successful save the action returns a notice; close the dialog and
  // refresh so the header greeting and account menu show the new name.
  useEffect(() => {
    if (state?.notice) {
      onClose();
      router.refresh();
    }
  }, [state?.notice, onClose, router]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby="edit-name-title"
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle id="edit-name-title">Edit your name</DialogTitle>
      <Box component="form" action={formAction}>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            This is the name shown on your profile and in greetings across the
            app.
          </DialogContentText>
          {state?.error ? (
            <Alert severity="error" sx={{ mb: 2 }}>
              {state.error}
            </Alert>
          ) : null}
          <TextField
            name="display_name"
            label="Your name"
            defaultValue={currentName}
            autoComplete="name"
            required
            fullWidth
            slotProps={{ htmlInput: { maxLength: DISPLAY_NAME_MAX_LENGTH } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} type="button">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
