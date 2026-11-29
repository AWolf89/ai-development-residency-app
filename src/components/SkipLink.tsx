import Box from "@mui/material/Box";
import { brand } from "@/theme-tokens";

/**
 * The id of the dashboard shell's main-content landmark. The skip link targets
 * `#${MAIN_CONTENT_ID}` and the `<main>` in the shell carries the same id, so
 * activating the link moves focus into the content region (WCAG SC 2.4.1).
 */
export const MAIN_CONTENT_ID = "main-content";

/**
 * "Skip to main content" bypass link (WCAG 2.2 SC 2.4.1, Bypass Blocks).
 *
 * Rendered as the FIRST focusable element of the dashboard shell — before the
 * sidebar nav — so a keyboard or screen-reader user can jump straight to the
 * page content instead of tabbing through the whole sidebar on every page.
 *
 * Visually hidden until focused: it sits off the top of the viewport and slides
 * into view on keyboard focus, then disappears again on blur. It is never
 * `display:none`/`hidden`, so it stays in the focus order and is announced.
 * A plain `<a>` (not the MUI/Next-routed Link) keeps native fragment navigation,
 * which — paired with `tabIndex={-1}` on the target `<main>` — moves focus into
 * the content region on activation.
 */
export default function SkipLink() {
  return (
    <Box
      component="a"
      href={`#${MAIN_CONTENT_ID}`}
      sx={{
        position: "fixed",
        top: 8,
        left: 8,
        // Above the fixed mobile AppBar (1100) and the sidebar Drawer (1200) on
        // MUI's zIndex scale. A plain number (not a theme callback): this renders
        // from the Server Component shell, so the sx must stay serializable.
        zIndex: 1400,
        px: 2,
        py: 1,
        borderRadius: 1,
        bgcolor: brand.sidebarBg,
        color: "#ffffff",
        fontSize: 15,
        fontWeight: 600,
        textDecoration: "none",
        // Hidden off-screen until focused; transform keeps it in the focus order.
        transform: "translateY(calc(-100% - 16px))",
        transition: "transform 120ms ease-in",
        "&:focus": { transform: "translateY(0)" },
      }}
    >
      Skip to main content
    </Box>
  );
}
