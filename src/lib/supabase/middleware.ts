import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  SESSION_MARKER_COOKIE,
  SESSION_MAX_AGE_MS,
  isAuthFlowPath,
  shouldForceReauth,
} from "@/lib/auth/session";

/**
 * Refreshes the Supabase auth session on every request and keeps the auth
 * cookies in sync between the request and the response. Without this, access
 * tokens silently expire and server-side reads lose the signed-in user.
 *
 * It also enforces the session policy (ADR-0030): if the user is signed in but
 * the sign-in marker is gone (browser was closed) or the 12-hour cap has
 * elapsed, it signs them out and redirects to /login.
 *
 * Returns the response that must be returned from the middleware so the
 * refreshed cookies reach the browser.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // IMPORTANT: Do not run code between createServerClient and getUser().
  // getUser() revalidates the token with Supabase and refreshes it if needed.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (
    user &&
    !isAuthFlowPath(request.nextUrl.pathname) &&
    shouldForceReauth({
      hasActiveMarker: request.cookies.has(SESSION_MARKER_COOKIE),
      lastSignInAt: user.last_sign_in_at,
      now: Date.now(),
      maxAgeMs: SESSION_MAX_AGE_MS,
    })
  ) {
    // Pause the stale session: signOut() clears the Supabase cookies (onto
    // supabaseResponse via setAll); we also drop the marker and send to /login.
    // Auth-flow paths (login/signup/reset, /auth/*) are exempt above, so this
    // only fires on the app's protected areas — no redirect loop.
    await supabase.auth.signOut();

    const redirectResponse = NextResponse.redirect(
      new URL("/login", request.url)
    );
    // Carry the cleared auth cookies that signOut() wrote onto the redirect.
    supabaseResponse.cookies
      .getAll()
      .forEach((cookie) => redirectResponse.cookies.set(cookie));
    redirectResponse.cookies.delete(SESSION_MARKER_COOKIE);
    return redirectResponse;
  }

  return supabaseResponse;
}
