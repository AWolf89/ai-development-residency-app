"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { confirmJobFunctionAction } from "@/lib/target-roles/actions";

/**
 * HITL confirm prompt for a fuzzy ("closest match") resolution (ADR-0028). The
 * side effect — persisting the link — runs only when the user accepts. Rejecting
 * just dismisses the prompt; the saved requirements remain shown below it.
 */
export default function ConfirmMatchBanner({
  roleId,
  suggestionName,
  suggestionCode,
}: {
  roleId: string;
  suggestionName: string;
  suggestionCode: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (dismissed) {
    return null;
  }

  function accept() {
    setError(null);
    startTransition(async () => {
      const result = await confirmJobFunctionAction(roleId, suggestionCode);
      if (result.error) {
        setError(result.error);
        return;
      }
      // Revalidated server-side; refresh so the page re-renders as "linked".
      router.refresh();
    });
  }

  return (
    <Alert severity="info" role="status">
      <Typography variant="body2" sx={{ mb: 1 }}>
        This role isn&apos;t linked to the Skills &amp; Practices Framework yet.
        The closest match looks like <strong>{suggestionName}</strong> — is that
        the right role?
      </Typography>
      <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", gap: 1 }}>
        <Button
          variant="contained"
          size="small"
          onClick={accept}
          disabled={pending}
        >
          {pending ? "Linking…" : `Yes, use ${suggestionName}`}
        </Button>
        <Button
          variant="text"
          size="small"
          onClick={() => setDismissed(true)}
          disabled={pending}
        >
          No, keep my requirements
        </Button>
      </Stack>
      {error ? (
        <Typography variant="body2" color="error" sx={{ mt: 1 }}>
          {error}
        </Typography>
      ) : null}
    </Alert>
  );
}
