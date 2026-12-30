"use client";

import { useState } from "react";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { logout } from "@/lib/auth/actions";
import EditNameDialog from "./EditNameDialog";

/**
 * The header account menu (build order 52): an avatar + display-name button that opens a
 * menu holding the profile identity, an Edit-name action, and sign-out.
 *
 * The avatar initial and the name shown here are the account's read-only identity (build order
 * 40): a name is set once at sign-up and shown, not rendered as an always-on text input. The
 * "Edit name" item opens a dialog to change it on demand. The name and initial are derived
 * server-side from the authenticated session (AC6) and passed in; this client component owns only
 * the menu open/closed and dialog open/closed UI state. The menu button carries the correct
 * `aria-haspopup`/`aria-expanded`/`aria-controls` and MUI's Menu manages focus and
 * Escape-to-close, so it is fully keyboard-operable (AC5). Log out still posts to the existing
 * `logout` Server Action, so sign-out behaviour is unchanged (AC2).
 */
export default function AccountMenu({
  displayName,
  initial,
  currentName,
}: {
  displayName: string;
  initial: string;
  /** The editable profile name, pre-filled into the Edit dialog (may be empty). */
  currentName: string;
}) {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [editOpen, setEditOpen] = useState(false);
  const open = Boolean(anchorEl);

  return (
    <>
      <Button
        id="account-menu-button"
        onClick={(event) => setAnchorEl(event.currentTarget)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? "account-menu" : undefined}
        variant="outlined"
        color="inherit"
        startIcon={
          <Avatar sx={{ width: 28, height: 28, fontSize: 14 }}>
            {initial}
          </Avatar>
        }
        endIcon={
          <Box component="span" aria-hidden="true">
            ▾
          </Box>
        }
      >
        {displayName}
      </Button>
      <Menu
        id="account-menu"
        anchorEl={anchorEl}
        open={open}
        onClose={() => setAnchorEl(null)}
        slotProps={{ list: { "aria-labelledby": "account-menu-button" } }}
      >
        <MenuItem
          onClick={() => {
            setAnchorEl(null);
            setEditOpen(true);
          }}
        >
          Edit name
        </MenuItem>
        <Divider />
        <MenuItem disableRipple sx={{ p: 0 }}>
          <Box component="form" action={logout} sx={{ width: "100%" }}>
            <Button
              type="submit"
              color="inherit"
              fullWidth
              sx={{ justifyContent: "flex-start", px: 2, py: 1 }}
            >
              Log out
            </Button>
          </Box>
        </MenuItem>
      </Menu>
      <EditNameDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        currentName={currentName}
      />
    </>
  );
}
