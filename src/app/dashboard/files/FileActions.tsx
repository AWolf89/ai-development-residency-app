"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import type { ProjectOption } from "@/components/ProjectPicker";
import { buildEvidenceHref, coverageLabel } from "@/lib/flow/file-actions";
import FileAnalyzeDialog from "./FileAnalyzeDialog";
import ProposeRecordsDialog from "./ProposeRecordsDialog";
import ReconcileDialog from "./ReconcileDialog";

type FileActionsProps = {
  fileId: string;
  fileName: string;
  /** Existing projects, forwarded to Propose records so it can attach to one (card 33). */
  projects: ProjectOption[];
  /** True once a guided-flow run anchored to this file has completed (AC4). */
  covered: boolean;
  /** Disabled while the list is busy (e.g. a file is uploading). */
  disabled?: boolean;
  /**
   * When provided, save notices are handed to the parent (e.g. the Sources list reuses its own
   * top-level Alert). When omitted, this component renders its own notice inline (e.g. the file
   * detail page). Either way it refreshes the route so the new covered/tag state shows.
   */
  onNotice?: (message: string) => void;
};

/**
 * The per-file evidence-building controls (card 56, ADR-0036). ONE primary "Build evidence" action
 * (the single-file guided flow) plus a `⋯` override that runs any single step — Analyze, Check for
 * conflicts, Propose records — each the existing HITL-gated dialog, now launched from a menu item.
 * This replaces the three loose per-file buttons so each agent has one canonical invocation.
 *
 * Humble Object: no agent logic lives here. "Build evidence" is a link to the flow's `?file=` entry
 * point (the flow page starts the run); the single steps are the existing dialogs, whose own
 * accept-only save stays the sole write path. The `⋯` menu holds plain menu items (keyboard-navigable);
 * each registers its dialog's `activate` via the dialog's trigger render-prop, so a menu click opens
 * and runs that step from an event handler — the dialog's HITL gate is untouched.
 */
export default function FileActions({
  fileId,
  fileName,
  projects,
  covered,
  disabled,
  onNotice,
}: FileActionsProps) {
  const router = useRouter();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const menuOpen = Boolean(anchorEl);

  // Each dialog registers its "open and run this step" function here (via its trigger render-prop),
  // so the menu items can launch them while the dialogs render as siblings, not inside the menu.
  const activators = useRef<{
    analyze?: () => void;
    reconcile?: () => void;
    propose?: () => void;
  }>({});

  function closeMenu() {
    setAnchorEl(null);
  }

  function launch(activate?: () => void) {
    closeMenu();
    activate?.();
  }

  function report(message: string) {
    if (onNotice) onNotice(message);
    else setNotice(message);
    router.refresh();
  }

  return (
    <Stack spacing={1.5} sx={{ minWidth: 0 }}>
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}
      >
        <Button
          variant="contained"
          href={disabled ? undefined : buildEvidenceHref(fileId)}
          disabled={disabled}
          aria-label={`Build evidence for ${fileName}`}
          sx={{ bgcolor: "#c2561f", "&:hover": { bgcolor: "#a84716" } }}
        >
          Build evidence
        </Button>
        <Chip
          size="small"
          label={coverageLabel(covered)}
          color={covered ? "success" : "default"}
          variant={covered ? "filled" : "outlined"}
          title={
            covered
              ? "You have finished the guided flow for this file"
              : "This file has not been through the guided flow yet"
          }
        />
        <IconButton
          aria-label={`More actions for ${fileName}`}
          aria-haspopup="true"
          aria-expanded={menuOpen}
          onClick={(e) => setAnchorEl(e.currentTarget)}
          disabled={disabled}
          size="small"
        >
          <MoreVertIcon />
        </IconButton>
      </Stack>

      <Menu anchorEl={anchorEl} open={menuOpen} onClose={closeMenu}>
        <MenuItem onClick={() => launch(activators.current.analyze)}>
          Analyze
        </MenuItem>
        <MenuItem onClick={() => launch(activators.current.reconcile)}>
          Check for conflicts
        </MenuItem>
        <MenuItem onClick={() => launch(activators.current.propose)}>
          Propose records
        </MenuItem>
      </Menu>

      {/*
       * The single-step dialogs render as siblings (not menu children, so the menu stays keyboard-
       * navigable). Each trigger render-prop registers its activate and renders no visible trigger;
       * the Dialog itself portals to the body and is unaffected when the menu closes.
       */}
      <FileAnalyzeDialog
        fileId={fileId}
        fileName={fileName}
        onSaved={(name) => report(`Saved tags for “${name}”.`)}
        trigger={(activate) => {
          activators.current.analyze = activate;
          return null;
        }}
      />
      <ReconcileDialog
        fileId={fileId}
        fileName={fileName}
        onSaved={({ fileName: name, saved }) =>
          report(
            saved > 0
              ? `Saved ${saved} reconciliation decision${saved === 1 ? "" : "s"} for “${name}”.`
              : `No decisions saved for “${name}”.`
          )
        }
        trigger={(activate) => {
          activators.current.reconcile = activate;
          return null;
        }}
      />
      <ProposeRecordsDialog
        fileId={fileId}
        fileName={fileName}
        projects={projects}
        onSaved={({ fileName: name, projectId, records }) => {
          const parts: string[] = [];
          if (projectId) parts.push("a project");
          if (records > 0)
            parts.push(`${records} record${records === 1 ? "" : "s"}`);
          const what = parts.length > 0 ? parts.join(" and ") : "nothing";
          report(`Saved ${what} from “${name}”.`);
        }}
        trigger={(activate) => {
          activators.current.propose = activate;
          return null;
        }}
      />

      {notice ? (
        <Alert severity="success" role="status" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      ) : null}
    </Stack>
  );
}
