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
  allowedHosts?: readonly string[] | null;
}): string | null {
  const host = params.host;
  if (!host) return null;

  // Host-header allow-list (PenTest F-06). The `Host`/`X-Forwarded-Host` header
  // is client-controlled, so a crafted request could point the post-sign-in
  // redirect at an attacker origin. When a canonical host set is configured we
  // build a redirect ONLY to a host on it; anything else fails safe (null). An
  // empty/absent list means no canonical host is configured (local dev), where
  // the header is trusted as-is.
  const allowed = params.allowedHosts;
  if (allowed && allowed.length > 0 && !allowed.includes(host)) {
    return null;
  }

  const proto = params.proto || "http";
  const safeNext = safeNextPath(params.next, "/dashboard");
  return `${proto}://${host}/auth/callback?next=${encodeURIComponent(
    safeNext
  )}`;
}

/**
 * Derive the canonical host allow-list from a configured site URL (PenTest
 * F-06). Returns the URL's host (e.g. `app.example.com`) as a single-element
 * list, or an empty list when `siteUrl` is absent or unparseable — in which case
 * {@link buildOAuthRedirectTo} does not restrict the host (local dev).
 *
 * Pure so it can be unit-tested; the Server Action passes
 * `process.env.NEXT_PUBLIC_SITE_URL`.
 */
export function allowedHostsFromSiteUrl(
  siteUrl: string | null | undefined
): string[] {
  if (!siteUrl) return [];
  try {
    return [new URL(siteUrl).host];
  } catch {
    return [];
  }
}
