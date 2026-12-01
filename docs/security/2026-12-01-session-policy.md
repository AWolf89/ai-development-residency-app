# Security review: Session policy (ADR-0030)

Date: 2026-12-01
Mode: Task
Scope: The Phase 1 session-policy change on branch feat/session-auth-policy — the pure helpers (`src/lib/auth/session.ts`), the sign-in marker set/clear in the Server Actions (`src/lib/auth/actions.ts`: `login`, `signup`, `logout`), and the force-reauth gate in the Supabase middleware (`src/lib/supabase/middleware.ts`).
Tools: npm audit (prod), manual review (OWASP Top 10: A01 access control, A07 auth/session, open-redirect, cookie flags, session fixation, fail-open analysis).

## Summary
| Severity | Open | Fixed | Accepted |
|---|---|---|---|
| Critical | 0 | 0 | 0 |
| High | 0 | 0 | 0 |
| Medium | 0 | 0 | 0 |
| Low | 0 | 0 | 0 |

No Critical or High findings — the release gate is not blocked.

## Findings

None.

## Areas reviewed and cleared

- **Marker cannot grant access or fix a session (A07).** `cea-auth-active=1` is a constant
  presence flag, not an identity or session token. An attacker who sets it in their own
  browser gains nothing: with no valid Supabase cookie, `supabase.auth.getUser()` returns no
  user, the force-reauth branch is never entered, and every dashboard page still redirects to
  `/login` on its own `getUser()` guard. Planting the marker on a victim (session fixation)
  conveys no authority either — it only relaxes the *browser-close* logout, and only for
  someone who *already* holds a valid session. Worst case, a user weakens their own
  browser-close protection; no cross-user impact.
- **12-hour cap cannot be bypassed by the client.** `isSessionExpired` reads
  `user.last_sign_in_at`, which comes from `supabase.auth.getUser()` — revalidated against
  Supabase server-side, not trusted from a client-held JWT. Forging the marker does not
  defeat the cap: `shouldForceReauth` still returns `true` once the cap elapses regardless of
  the marker. There is no client-controlled input that can extend the session past 12h.
- **No open redirect (A01).** The redirect target is a hardcoded `new URL("/login",
  request.url)` — a fixed path. No `returnTo`/`next` parameter is read from the request, so
  there is no attacker-controlled redirect destination.
- **No redirect loop / DoS.** When the request is already for `/login`, the middleware clears
  cookies and returns without redirecting. On other paths, `signOut()` clears the Supabase
  cookies (copied onto the redirect), so the subsequent `/login` load has no user and does
  not re-trigger the gate.
- **Cookie flags.** The marker is `httpOnly` (not readable by JS, so XSS cannot exfiltrate or
  read it), `secure` in production, `sameSite=lax`, `path=/`, and has no `maxAge`/`expires`
  (session cookie). `sameSite=lax` is sufficient because the marker is not a
  capability/CSRF-sensitive token.
- **Fail-closed defaults.** Missing or unparseable `last_sign_in_at` is treated as expired;
  an absent marker forces re-auth. The gate only *relaxes* when both the marker is present and
  the session is within 12h, so every indeterminate state errors toward signing the user out.
  A thrown `signOut()` surfaces as a request error rather than letting a stale session pass.

## Observations (outside this task — not changed)
- **Dependency scan:** `npm audit --omit=dev` reports **0 vulnerabilities** in production
  dependencies. This change added no dependencies.
- **No error logging in the auth Server Actions:** `login`/`signup`/`logout` return friendly
  errors but log nothing (A09, defence-in-depth). Pre-existing pattern across `actions.ts`,
  left unchanged.
