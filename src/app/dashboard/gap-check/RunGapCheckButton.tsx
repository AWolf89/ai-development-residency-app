"use client";

import { useRef } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { visuallyHidden } from "@mui/utils";
import { useFormStatus } from "react-dom";
import { newRequestId } from "@/lib/idempotency/request-id";
import { runGapCheck } from "./actions";

function SubmitButton({
  label,
  onSubmitClick,
}: {
  label: string;
  onSubmitClick: () => void;
}) {
  const { pending } = useFormStatus();
  return (
    <>
      <Button
        type="submit"
        variant="contained"
        disabled={pending}
        onClick={onSubmitClick}
      >
        {pending ? "Checking your evidence…" : label}
      </Button>
      {/* A disabled button's label change isn't announced; mirror it in a live
          region so screen readers hear the gap check start (WCAG 4.1.3). */}
      <Box component="span" role="status" sx={visuallyHidden}>
        {pending ? "Checking your evidence…" : ""}
      </Box>
    </>
  );
}

/**
 * The on-demand trigger for a gap check (ADR-0012). A tiny client wrapper so the button
 * can show a pending state while the Server Action classifies every requirement; all the
 * work happens server-side in `runGapCheck`.
 */
export default function RunGapCheckButton({
  roleId,
  hasAssessments,
}: {
  roleId: string;
  hasAssessments: boolean;
}) {
  // A fresh idempotency id per click (not per mount): re-running the gap check is a
  // supported, legitimate action, so each submit must get its own id while a single
  // click's redelivery is deduped (PenTest F-04). Set on the hidden input via a ref
  // just before the native submit serialises the form.
  const requestIdRef = useRef<HTMLInputElement>(null);
  return (
    <Box component="form" action={runGapCheck}>
      <input type="hidden" name="roleId" value={roleId} />
      <input
        type="hidden"
        name="request_id"
        defaultValue=""
        ref={requestIdRef}
      />
      <SubmitButton
        label={hasAssessments ? "Re-run gap check" : "Run gap check"}
        onSubmitClick={() => {
          if (requestIdRef.current) {
            requestIdRef.current.value = newRequestId();
          }
        }}
      />
    </Box>
  );
}
