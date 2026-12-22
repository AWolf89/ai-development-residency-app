"use client";

import { useState, useTransition } from "react";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import Stack from "@mui/material/Stack";
import { useRouter } from "next/navigation";
import { unlinkFileFromProjectAction } from "@/lib/files/actions";

/**
 * Remove a single file from the project's Evidence (card 34). Clears the file's
 * project link only — the file row and its bytes are never deleted. Thin wrapper
 * over the RLS-guarded Server Action; refreshes the page on success.
 */
export default function UnlinkFileButton({
  projectId,
  fileId,
  fileName,
}: {
  projectId: string;
  fileId: string;
  fileName: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function unlink() {
    setError(null);
    startTransition(async () => {
      const result = await unlinkFileFromProjectAction(projectId, fileId);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
      {error ? (
        <Typography role="alert" variant="caption" color="error">
          {error}
        </Typography>
      ) : null}
      <Button
        variant="text"
        size="small"
        onClick={unlink}
        disabled={pending}
        aria-label={`Unlink ${fileName} from this project`}
        sx={{ color: "text.secondary", fontWeight: 600, flexShrink: 0 }}
      >
        {pending ? "Removing…" : "Unlink"}
      </Button>
    </Stack>
  );
}
