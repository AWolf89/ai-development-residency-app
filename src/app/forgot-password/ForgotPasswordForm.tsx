"use client";

import { useActionState } from "react";
import NextLink from "next/link";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { requestPasswordReset } from "@/lib/auth/actions";

export default function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(
    requestPasswordReset,
    undefined
  );

  return (
    <Container maxWidth="xs" sx={{ py: 10 }}>
      <Box component="form" action={formAction}>
        <Stack spacing={3}>
          <Typography variant="h4" component="h1">
            Reset your password
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Enter your email and we&apos;ll send you a link to set a new
            password.
          </Typography>

          {state?.error ? <Alert severity="error">{state.error}</Alert> : null}
          {state?.notice ? (
            <Alert severity="success">{state.notice}</Alert>
          ) : null}

          <TextField
            name="email"
            type="email"
            label="Email"
            autoComplete="email"
            required
            fullWidth
          />

          <Button
            type="submit"
            variant="contained"
            size="large"
            disabled={pending}
          >
            {pending ? "Please wait…" : "Send reset link"}
          </Button>

          <Typography variant="body2" color="text.secondary">
            Remembered it?{" "}
            <Link component={NextLink} href="/login">
              Log in
            </Link>
          </Typography>
        </Stack>
      </Box>
    </Container>
  );
}
