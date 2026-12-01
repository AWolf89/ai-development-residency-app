/**
 * Pure, dependency-free redirect-target validation.
 *
 * Auth callbacks carry a `next` path to return the user to after a sign-in or
 * password reset. An attacker-supplied `next` must never send the browser to
 * another origin (open redirect), so only root-relative, same-origin paths are
 * allowed; anything else falls back to a safe default.
 */

/**
 * Return `next` only when it is a safe same-origin path, else `fallback`.
 * Rejects non-strings, non-root paths, protocol-relative (`//host`) and
 * backslash (`/\host`) tricks that browsers can resolve to another origin.
 */
export function safeNextPath(
  next: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/")) return fallback;
  if (next.startsWith("//")) return fallback;
  if (next.startsWith("/\\")) return fallback;
  return next;
}
