import { cookies } from "next/headers";
import {
  SESSION_MARKER_COOKIE,
  SESSION_MARKER_VALUE,
  sessionMarkerCookieOptions,
} from "@/lib/auth/session";

/**
 * Set / clear the session-scoped sign-in marker (ADR-0030), shared by every
 * sign-in path (password login/signup, the OAuth + recovery callback) so they
 * all behave the same. Thin cookie wrappers; the policy lives in session.ts.
 */

/** Set the marker on a successful sign-in. No expiry, so it dies on browser close. */
export async function setSessionMarker(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(
    SESSION_MARKER_COOKIE,
    SESSION_MARKER_VALUE,
    sessionMarkerCookieOptions(process.env.NODE_ENV === "production")
  );
}

/** Clear the marker on sign-out. */
export async function clearSessionMarker(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_MARKER_COOKIE);
}
