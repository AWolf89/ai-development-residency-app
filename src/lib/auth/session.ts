/**
 * Pure, dependency-free session-policy logic (ADR-0030).
 *
 * Two guarantees, both decided here and merely wired by the middleware
 * (Humble Object): re-authenticate when the app is reopened in a fresh browser
 * session, and re-authenticate once a fixed time has passed since sign-in.
 *
 * Kept free of Next.js and Supabase so it can be unit-tested with canned inputs.
 */

/** Force re-auth this long after sign-in, regardless of activity (12 hours). */
export const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;

/**
 * Session-scoped marker cookie set only by a successful sign-in. It has no
 * stored expiry, so the browser drops it when the browser session ends; its
 * absence (while Supabase still reports a user) means the browser was closed
 * and reopened. It is a presence flag only — it carries no identity and grants
 * nothing. Real authority stays with the Supabase session cookie + RLS.
 */
export const SESSION_MARKER_COOKIE = "cea-auth-active";
export const SESSION_MARKER_VALUE = "1";

export type SessionMarkerCookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
};

/**
 * Cookie options for the sign-in marker. No `maxAge`/`expires` on purpose — that
 * is what makes it a session cookie the browser discards on close. `secure` is
 * on in production only, so local HTTP development still works.
 */
export function sessionMarkerCookieOptions(
  isProduction: boolean
): SessionMarkerCookieOptions {
  return { httpOnly: true, sameSite: "lax", secure: isProduction, path: "/" };
}

/**
 * True when the session is older than the absolute cap. `lastSignInAt` is
 * Supabase's `user.last_sign_in_at` (not bumped by silent token refreshes).
 * Missing or unparseable timestamps fail closed (expired), so an indeterminate
 * session is treated as needing a fresh sign-in.
 */
export function isSessionExpired(
  lastSignInAt: string | null | undefined,
  now: number,
  maxAgeMs: number
): boolean {
  if (!lastSignInAt) return true;
  const signedInAt = Date.parse(lastSignInAt);
  if (Number.isNaN(signedInAt)) return true;
  return now - signedInAt >= maxAgeMs;
}

/**
 * Public auth-flow routes where the session policy must NOT force a re-auth:
 * the sign-in/up pages and the password-reset funnel. A recovery session can
 * carry a stale `last_sign_in_at`, so enforcing the cap here would bounce the
 * user out of the very flow meant to get them back in. The app's protected
 * areas are unaffected.
 */
const AUTH_FLOW_PATHS = new Set([
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
]);

export function isAuthFlowPath(pathname: string): boolean {
  return AUTH_FLOW_PATHS.has(pathname) || pathname.startsWith("/auth/");
}

/**
 * Whether the middleware should sign the user out and send them to /login.
 * Call only when Supabase reports a signed-in user. Two triggers: the browser
 * was closed (marker gone) or the absolute cap has elapsed.
 */
export function shouldForceReauth(params: {
  hasActiveMarker: boolean;
  lastSignInAt: string | null | undefined;
  now: number;
  maxAgeMs: number;
}): boolean {
  if (!params.hasActiveMarker) return true;
  return isSessionExpired(params.lastSignInAt, params.now, params.maxAgeMs);
}
