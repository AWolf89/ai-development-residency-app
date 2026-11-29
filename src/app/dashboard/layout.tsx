import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Toolbar from "@mui/material/Toolbar";
import Sidebar from "@/components/Sidebar";
import SkipLink, { MAIN_CONTENT_ID } from "@/components/SkipLink";

/**
 * Shell for all signed-in pages: the navy sidebar nav beside a cream main area.
 * Individual pages keep their own auth guards.
 */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: "flex",
        minHeight: "100vh",
        bgcolor: "background.default",
      }}
    >
      {/* First focusable element: bypass the sidebar straight to content (SC 2.4.1). */}
      <SkipLink />
      <Sidebar />
      <Box
        component="main"
        id={MAIN_CONTENT_ID}
        // Programmatic focus target for the skip link; not in the Tab order, so
        // suppress the region outline (the links/controls inside keep their own).
        tabIndex={-1}
        sx={{ flex: 1, minWidth: 0, outline: "none" }}
      >
        {/* Spacer so content clears the fixed top bar on mobile. */}
        <Toolbar sx={{ display: { xs: "block", md: "none" } }} />
        {children}
      </Box>
    </Box>
  );
}
