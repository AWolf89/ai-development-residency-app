"use client";

import { useState, useTransition } from "react";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormGroup from "@mui/material/FormGroup";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useRouter } from "next/navigation";
import type { LinkableFile } from "@/lib/files/link-picker";
import { linkFilesToProjectAction } from "@/lib/files/actions";
import { brand } from "@/theme-tokens";

/**
 * Project Evidence "Link existing files" control (card 34). Opens a dialog of the
 * owner's files that aren't already in this project (unassigned first, then files
 * in another project, flagged so reassigning is a conscious choice). Confirming
 * calls the RLS-guarded link action and refreshes the page.
 *
 * Humble Object: the decision of what is linkable is made by the pure
 * `partitionLinkableFiles` selector in the Server Component; this component only
 * collects a selection and submits it. Cancelling writes nothing.
 */
export default function LinkFilesDialog({
  projectId,
  linkable,
}: {
  projectId: string;
  linkable: LinkableFile[];
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function close() {
    setOpen(false);
    setSelected(new Set());
    setError(null);
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function confirm() {
    const fileIds = [...selected];
    // Empty selection is a deliberate no-op: just close, change nothing.
    if (fileIds.length === 0) {
      close();
      return;
    }
    startTransition(async () => {
      const result = await linkFilesToProjectAction(projectId, fileIds);
      if (result.error) {
        setError(result.error);
        return;
      }
      close();
      router.refresh();
    });
  }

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
        + Link existing files
      </Button>
      <Dialog
        open={open}
        onClose={close}
        aria-label="Link existing files to this project"
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Link existing files</DialogTitle>
        <DialogContent>
          {linkable.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              All of your files are already in this project. Upload a new file
              above to add more evidence.
            </Typography>
          ) : (
            <Stack spacing={1.5}>
              <Typography variant="body2" color="text.secondary">
                Pick files to add to this project. A file already in another
                project will move here.
              </Typography>
              <FormGroup>
                {linkable.map((f) => (
                  <FormControlLabel
                    key={f.id}
                    control={
                      <Checkbox
                        checked={selected.has(f.id)}
                        onChange={() => toggle(f.id)}
                      />
                    }
                    label={
                      <span>
                        {f.name}
                        {f.currentProjectName ? (
                          <Typography
                            component="span"
                            variant="caption"
                            color="text.secondary"
                            sx={{ ml: 1 }}
                          >
                            currently in {f.currentProjectName}
                          </Typography>
                        ) : null}
                      </span>
                    }
                  />
                ))}
              </FormGroup>
              {error ? (
                <Typography role="alert" variant="body2" color="error">
                  {error}
                </Typography>
              ) : null}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={close} disabled={pending}>
            Cancel
          </Button>
          {linkable.length > 0 ? (
            <Button
              variant="contained"
              onClick={confirm}
              disabled={pending || selected.size === 0}
            >
              {pending
                ? "Linking…"
                : `Link ${selected.size || ""} file${selected.size === 1 ? "" : "s"}`.trim()}
            </Button>
          ) : null}
        </DialogActions>
      </Dialog>
    </>
  );
}
