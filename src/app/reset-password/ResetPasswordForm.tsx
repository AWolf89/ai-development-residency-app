"use client";

import { useActionState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { updatePassword } from "@/lib/auth/actions";

export default function ResetPasswordForm() {
  const [state, formAction, pending] = useActionState(
    updatePassword,
    undefined
  );

  return (
    <Container maxWidth="xs" sx={{ py: 10 }}>
      <Box component="form" action={formAction}>
        <Stack spacing={3}>
          <Typography variant="h4" component="h1">
            Choose a new password
          </Typography>

          {state?.error ? <Alert severity="error">{state.error}</Alert> : null}

          <TextField
            name="password"
            type="password"
            label="New password"
            autoComplete="new-password"
            required
            fullWidth
          />

          <Button
            type="submit"
            variant="contained"
            size="large"
            disabled={pending}
          >
            {pending ? "Please wait…" : "Update password"}
          </Button>
        </Stack>
      </Box>
    </Container>
  );
}
