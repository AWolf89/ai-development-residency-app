"use client";

import { useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { visuallyHidden } from "@mui/utils";
import { newRequestId } from "@/lib/idempotency/request-id";
import {
  initialGapProgress,
  reduceGapProgress,
  gapProgressLabel,
  gapProgressPercent,
} from "@/lib/gap/progress";
import { runGapCheck, classifyRequirementForRole } from "./actions";

/**
 * The on-demand trigger for a gap check (ADR-0012), with real per-requirement
 * progress (card F4). The gap check spends ~one model call per requirement, so a
 * role with many requirements can take ~15s; a single indefinite spinner made that
 * wait read as frozen. Here the client drives the requirements one at a time and
 * advances an "N of M" counter + a determinate bar as each resolves, announcing each
 * step through a `role="status"` live region (reusing the app's WCAG 4.1.3 pattern).
 *
 * Progressive enhancement: the element is a real `<form action={runGapCheck}>`, so
 * with JavaScript disabled it still posts the batch action (one spinner, old
 * behaviour). With JS, `onSubmit` is intercepted to run the incremental loop instead.
 * All progress maths is the pure `reduceGapProgress` router; this stays a thin shell.
 */
export default function GapCheckRunner({
  roleId,
  requirementIds,
  hasAssessments,
}: {
  roleId: string;
  requirementIds: string[];
  hasAssessments: boolean;
}) {
  const router = useRouter();
  const [progress, dispatch] = useReducer(
    reduceGapProgress,
    initialGapProgress
  );
  const [running, setRunning] = useState(false);
  // Fallback-only id for the no-JS batch submit; the JS loop mints its own per call.
  const requestIdRef = useRef<HTMLInputElement>(null);

  const label = hasAssessments ? "Re-run gap check" : "Run gap check";

  async function run() {
    setRunning(true);
    dispatch({ type: "start", total: requirementIds.length });
    for (const requirementId of requirementIds) {
      try {
        await classifyRequirementForRole({
          roleId,
          requirementId,
          requestId: newRequestId(),
        });
      } catch (err) {
        // One requirement failing must not stop the run; its row stays "Not checked"
        // and the user can re-run. The counter still advances so progress is honest.
        console.error("gap check: a requirement failed to classify", err);
      }
      dispatch({ type: "requirement_done" });
    }
    dispatch({ type: "finish" });
    // Pull in the freshly persisted rows so the results table reflects the run.
    router.refresh();
    setRunning(false);
  }

  const announce = gapProgressLabel(progress);
  const percent = gapProgressPercent(progress);
  const showBar = running || progress.phase === "complete";

  return (
    <Stack spacing={1.5} sx={{ alignItems: "flex-end" }}>
      <Box
        component="form"
        action={runGapCheck}
        onSubmit={(event) => {
          // JS path: drive the incremental loop instead of the batch post.
          event.preventDefault();
          if (!running && requirementIds.length > 0) {
            void run();
          }
        }}
      >
        <input type="hidden" name="roleId" value={roleId} />
        <input
          type="hidden"
          name="request_id"
          defaultValue=""
          ref={requestIdRef}
        />
        <Button
          type="submit"
          variant="contained"
          disabled={running}
          onClick={() => {
            // Only reached when JS runs; mint a fallback id in case submit isn't
            // intercepted (progressive enhancement safety).
            if (requestIdRef.current) {
              requestIdRef.current.value = newRequestId();
            }
          }}
        >
          {running ? "Checking your evidence…" : label}
        </Button>
      </Box>

      {showBar ? (
        <Box sx={{ width: { xs: "100%", sm: 280 } }}>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mb: 0.5, textAlign: { xs: "left", sm: "right" } }}
          >
            {progress.phase === "complete"
              ? `${progress.total} of ${progress.total} checked`
              : `${progress.done} of ${progress.total} checked`}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={percent}
            aria-label="Gap check progress"
          />
        </Box>
      ) : null}

      {/* Mirror progress into a live region so screen readers hear each step and the
          completion (WCAG 4.1.3) — the same visually-hidden status pattern the app
          already uses, not a new one. */}
      <Box component="span" role="status" sx={visuallyHidden}>
        {announce}
      </Box>
    </Stack>
  );
}
