"use client";

import { useEffect } from "react";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";

/**
 * Route-segment error boundary (PenTest F-08, OWASP A05 / Error Handling).
 *
 * Next.js renders this Client Component when a Server Component or client render
 * throws. It shows a generic, friendly message and a retry affordance — it does
 * NOT render `error.message` or the stack, so an unexpected failure never leaks
 * internal detail (SQL, file paths, env) to the browser. The framework strips
 * the real message in production anyway and gives us a `digest` to correlate
 * with server logs; we surface only that opaque id.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log to the console (and thus the platform's captured logs) for triage.
    // Never shown to the user.
    console.error(error);
  }, [error]);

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
            Something went wrong
          </Typography>
          <Typography variant="body1" color="text.secondary">
            An unexpected error occurred while loading this page. You can try
            again, or head back to your dashboard.
          </Typography>
          {error.digest ? (
            <Typography variant="body2" color="text.secondary">
              Reference code: <code>{error.digest}</code>
            </Typography>
          ) : null}
          <Stack direction="row" spacing={2}>
            <Button onClick={() => reset()} variant="contained" size="large">
              Try again
            </Button>
            <Button href="/dashboard" variant="outlined" size="large">
              Go to dashboard
            </Button>
          </Stack>
        </Stack>
      </Container>
    </Box>
  );
}
