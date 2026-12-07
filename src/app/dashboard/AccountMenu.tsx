"use client";

import { useState } from "react";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { logout } from "@/lib/auth/actions";

/**
 * The header account menu (build order 52): an avatar + display-name button that opens a
 * menu holding the sign-out action, replacing the bare "Log out" button to match the mockup.
 *
 * The name and initial are derived server-side from the authenticated session (AC6) and passed
 * in; this client component only owns the open/closed UI state. The menu button carries the
 * correct `aria-haspopup`/`aria-expanded`/`aria-controls` and MUI's Menu manages focus and
 * Escape-to-close, so it is fully keyboard-operable (AC5). Log out still posts to the existing
 * `logout` Server Action, so sign-out behaviour is unchanged (AC2).
 */
export default function AccountMenu({
  displayName,
  initial,
}: {
  displayName: string;
  initial: string;
}) {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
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
    </>
  );
}
