/**
 * Pure, dependency-free OAuth redirect-target builder (ADR-0031).
 *
 * The Google sign-in Server Action must tell Supabase where to return the user
 * after Google authenticates them: our own `/auth/callback` route, which then
 * exchanges the code and sets the ADR-0030 session marker. That URL must be
 * absolute (Supabase needs a full origin) and must carry a *safe* `next` so an
 * attacker cannot turn the post-sign-in redirect into an open redirect.
 *
 * Kept free of Next.js and Supabase so it can be unit-tested with canned inputs
 * (Humble Object); the Server Action only reads request headers and wires them
 * in.
 */

import { safeNextPath } from "@/lib/auth/redirect";

/**
 * Build `<proto>://<host>/auth/callback?next=<safe-encoded-next>`.
 *
 * Returns `null` when `host` is absent, since an absolute URL cannot be built
 * without it — the caller then fails safe rather than sending Supabase a
 * relative or malformed `redirectTo`.
 *
 * `next` is validated with {@link safeNextPath} (root-relative, same-origin
 * only) before being URL-encoded, so a crafted `next` falls back to
 * `/dashboard` instead of redirecting off-origin.
 */
export function buildOAuthRedirectTo(params: {
  host: string | null | undefined;
  proto?: string | null;
  next?: string | null;
}): string | null {
  const host = params.host;
  if (!host) return null;

  const proto = params.proto || "http";
  const safeNext = safeNextPath(params.next, "/dashboard");
  return `${proto}://${host}/auth/callback?next=${encodeURIComponent(
    safeNext
  )}`;
}
