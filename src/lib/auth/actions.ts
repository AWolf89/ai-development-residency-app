"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { validateCredentials, validatePassword } from "@/lib/auth/validation";
import { validateDisplayName } from "@/lib/profile/identity";
import { setSessionMarker, clearSessionMarker } from "@/lib/auth/marker";
import {
  allowedHostsFromSiteUrl,
  buildOAuthRedirectTo,
} from "@/lib/auth/oauth";

/**
 * Result shape returned to a form via `useActionState`.
 * `error` shows a problem; `notice` shows a non-error message (e.g. "check your
 * email"). A successful login/signup redirects instead of returning.
 */
export type AuthState = {
  error?: string;
  notice?: string;
};

export async function login(
  _prevState: AuthState | undefined,
  formData: FormData
): Promise<AuthState> {
  const result = validateCredentials(
    formData.get("email"),
    formData.get("password")
  );
  if (!result.ok) {
    return { error: result.error };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(result.value);
  if (error) {
    return { error: error.message };
  }

  await setSessionMarker();
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function signup(
  _prevState: AuthState | undefined,
  formData: FormData
): Promise<AuthState> {
  const result = validateCredentials(
    formData.get("email"),
    formData.get("password")
  );
  if (!result.ok) {
    return { error: result.error };
  }

  // Capture the display name at account creation (build order 40). It travels as
  // user metadata on sign-up; the `handle_new_user` DB trigger copies
  // `raw_user_meta_data->>'display_name'` into the user's own `profiles` row, so
  // the name is persisted with no extra write here. (Google sign-ups go through
  // `signInWithGoogle` instead and carry their name in auth metadata.)
  const nameResult = validateDisplayName(formData.get("display_name"));
  if (!nameResult.ok) {
    return { error: nameResult.error };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...result.value,
    options: { data: { display_name: nameResult.value } },
  });
  if (error) {
    return { error: error.message };
  }

  // When email confirmation is required, no session is returned yet.
  if (!data.session) {
    return {
      notice:
        "Account created. Check your email to confirm your address, then log in.",
    };
  }

  await setSessionMarker();
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

/**
 * Start Google OAuth sign-in (ADR-0031). Supabase builds the provider
 * authorization URL (PKCE); we redirect the browser to it. Google returns the
 * user to our shared /auth/callback route, which exchanges the code and sets the
 * ADR-0030 session marker — so a Google session gets the same marker + 12h cap
 * as email/password, with no second callback. The Google client secret lives
 * only in the Supabase dashboard, never in this repo.
 *
 * Always redirects: to the Google URL on success, or back to /login with a
 * known error code on any failure. The redirect-target building lives in the
 * pure `buildOAuthRedirectTo` helper; this action is the thin wrapper.
 */
export async function signInWithGoogle(): Promise<void> {
  const headerStore = await headers();
  const redirectTo = buildOAuthRedirectTo({
    host: headerStore.get("host"),
    proto: headerStore.get("x-forwarded-proto"),
    // Only build a redirect to our canonical host (PenTest F-06); the Host
    // header is client-controlled. Empty in local dev (no NEXT_PUBLIC_SITE_URL).
    allowedHosts: allowedHostsFromSiteUrl(process.env.NEXT_PUBLIC_SITE_URL),
  });
  if (!redirectTo) {
    // No host header → cannot build an absolute callback URL. Fail safe.
    redirect("/login?error=oauth_failed");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });
  if (error || !data.url) {
    redirect("/login?error=oauth_failed");
  }

  redirect(data.url);
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();

  await clearSessionMarker();

  revalidatePath("/", "layout");
  redirect("/login");
}

/**
 * Step 1 of password reset: email a recovery link. The response is always the
 * same neutral notice whether or not an account exists, so the form cannot be
 * used to discover which emails are registered (no account enumeration). The
 * link returns the user to /auth/callback, which forwards to /reset-password.
 */
export async function requestPasswordReset(
  _prevState: AuthState | undefined,
  formData: FormData
): Promise<AuthState> {
  const neutralNotice: AuthState = {
    notice:
      "If an account exists for that email, we've sent a link to reset your password.",
  };

  const email = formData.get("email");
  if (typeof email !== "string" || email.trim() === "") {
    return { error: "Enter your email address." };
  }

  const headerStore = await headers();
  const host = headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") ?? "http";
  if (!host) {
    // Cannot build an absolute redirect without the host; fail safe.
    return neutralNotice;
  }
  const redirectTo = `${proto}://${host}/auth/callback?next=${encodeURIComponent(
    "/reset-password"
  )}`;

  const supabase = await createClient();
  // Ignore the result on purpose: a missing account must look identical to a
  // real one. Supabase also rate-limits this call server-side.
  await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });

  return neutralNotice;
}

/**
 * Step 2 of password reset: set the new password. Reachable only with a live
 * recovery session (established by /auth/callback from the emailed code); the
 * page guards that before rendering the form.
 */
export async function updatePassword(
  _prevState: AuthState | undefined,
  formData: FormData
): Promise<AuthState> {
  const result = validatePassword(formData.get("password"));
  if (!result.ok) {
    return { error: result.error };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      error:
        "Your reset link has expired. Request a new one from the login page.",
    };
  }

  const { error } = await supabase.auth.updateUser({ password: result.value });
  if (error) {
    return { error: error.message };
  }

  // End the recovery session and have the user sign in with the new password.
  // This guarantees a fresh last_sign_in_at (so the 12h cap starts clean) and
  // follows the usual "re-authenticate after a password change" practice.
  await supabase.auth.signOut();
  await clearSessionMarker();
  revalidatePath("/", "layout");
  redirect("/login?notice=password_updated");
}
