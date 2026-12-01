import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { setSessionMarker } from "@/lib/auth/marker";
import { safeNextPath } from "@/lib/auth/redirect";

/**
 * OAuth / password-recovery callback. Supabase sends the user here with a
 * one-time `code`; we exchange it for a session, set the ADR-0030 sign-in
 * marker, and forward to a validated same-origin `next` (default /dashboard).
 * Shared by the password-reset flow now and Google sign-in (card 48) later.
 *
 * Note: the PKCE code must be exchanged in the same browser that started the
 * flow (the code verifier is cookie-bound), so recovery links should be opened
 * where they were requested.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"), "/dashboard");

  const loginWithError = () =>
    NextResponse.redirect(`${origin}/login?error=expired_link`);

  if (!code) {
    return loginWithError();
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return loginWithError();
  }

  await setSessionMarker();
  return NextResponse.redirect(`${origin}${next}`);
}
