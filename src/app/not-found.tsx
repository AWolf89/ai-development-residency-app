import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Page not found",
};

/**
 * Global 404 page (PenTest F-08). Next.js renders this for an unmatched route or
 * a `notFound()` call. A friendly, generic page — it reveals nothing about the
 * app's internal routes or state.
 */
export default function NotFound() {
  return (
    <Box
      component="main"
      sx={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        py: 8,
      }}
    >
      <Container maxWidth="sm">
        <Stack spacing={3} sx={{ alignItems: "flex-start" }}>
          <Typography variant="h3" component="h1">
            Page not found
          </Typography>
          <Typography variant="body1" color="text.secondary">
            We couldn&apos;t find the page you were looking for. It may have
            been moved, or the link may be out of date.
          </Typography>
          <Button href="/dashboard" variant="contained" size="large">
            Go to dashboard
          </Button>
        </Stack>
      </Container>
    </Box>
  );
}
