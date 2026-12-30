"use client";

import { useActionState } from "react";
import NextLink from "next/link";
import GoogleIcon from "@mui/icons-material/Google";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Divider from "@mui/material/Divider";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { AuthState } from "@/lib/auth/actions";
import { DISPLAY_NAME_MAX_LENGTH } from "@/lib/profile/identity";

type AuthAction = (
  prevState: AuthState | undefined,
  formData: FormData
) => Promise<AuthState>;

/** A side-effect-only action for the Google button (always redirects). */
type OAuthAction = () => Promise<void>;

type AuthFormProps = {
  action: AuthAction;
  title: string;
  submitLabel: string;
  altText: string;
  altHref: string;
  altLinkLabel: string;
  /** Error from a redirect (e.g. a failed callback), shown until the form is submitted. */
  initialError?: string;
  /** Success notice from a redirect (e.g. after a password reset). */
  initialNotice?: string;
  /** When set, render a "Forgot password?" link to this href. */
  forgotHref?: string;
  /**
   * When true, render a required "Your name" field (sign-up only). The name is
   * submitted with the same form as `display_name`, so the sign-up action saves
   * it as the account's display name (build order 40).
   */
  nameField?: boolean;
  /**
   * When set, render a "Continue with Google" button that submits to this
   * Server Action (ADR-0031). The button lives in its own form, since it must
   * not be nested inside the email/password form.
   */
  oauthAction?: OAuthAction;
};

export default function AuthForm({
  action,
  title,
  submitLabel,
  altText,
  altHref,
  altLinkLabel,
  initialError,
  initialNotice,
  forgotHref,
  oauthAction,
  nameField,
}: AuthFormProps) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const errorMessage = state?.error ?? initialError;
  const noticeMessage = state?.notice ?? initialNotice;

  return (
    <Container maxWidth="xs" sx={{ py: 10 }}>
      <Stack spacing={3}>
        <Typography variant="h4" component="h1">
          {title}
        </Typography>

        {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}
        {noticeMessage ? (
          <Alert severity="success">{noticeMessage}</Alert>
        ) : null}

        <Box component="form" action={formAction}>
          <Stack spacing={3}>
            {nameField ? (
              <TextField
                name="display_name"
                type="text"
                label="Your name"
                autoComplete="name"
                required
                fullWidth
                slotProps={{
                  htmlInput: { maxLength: DISPLAY_NAME_MAX_LENGTH },
                }}
              />
            ) : null}
            <TextField
              name="email"
              type="email"
              label="Email"
              autoComplete="email"
              required
              fullWidth
            />
            <TextField
              name="password"
              type="password"
              label="Password"
              autoComplete="current-password"
              required
              fullWidth
            />

            {forgotHref ? (
              <Link
                component={NextLink}
                href={forgotHref}
                variant="body2"
                sx={{ alignSelf: "flex-start", mt: -1 }}
              >
                Forgot password?
              </Link>
            ) : null}

            <Button
              type="submit"
              variant="contained"
              size="large"
              disabled={pending}
            >
              {pending ? "Please wait…" : submitLabel}
            </Button>
          </Stack>
        </Box>

        {oauthAction ? (
          <>
            <Divider>or</Divider>
            <Box component="form" action={oauthAction}>
              <Button
                type="submit"
                variant="outlined"
                size="large"
                fullWidth
                startIcon={<GoogleIcon sx={{ color: "#4285f4" }} />}
                sx={{
                  color: "text.primary",
                  borderColor: "divider",
                  "&:hover": {
                    borderColor: "text.secondary",
                    bgcolor: "action.hover",
                  },
                }}
              >
                Continue with Google
              </Button>
            </Box>
          </>
        ) : null}

        <Typography variant="body2" color="text.secondary">
          {altText}{" "}
          <Link component={NextLink} href={altHref}>
            {altLinkLabel}
          </Link>
        </Typography>
      </Stack>
    </Container>
  );
}
