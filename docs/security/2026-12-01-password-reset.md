# Security review: Forgot / reset password flow

Date: 2026-12-01
Mode: Task
Scope: The password-reset flow on branch feat/password-reset — `requestPasswordReset` / `updatePassword` (`src/lib/auth/actions.ts`), the callback route (`src/app/auth/callback/route.ts`), the forgot/reset pages and forms, `safeNextPath` (`src/lib/auth/redirect.ts`), `validatePassword` (`src/lib/auth/validation.ts`), the shared marker helper (`src/lib/auth/marker.ts`), the coded redirect messages (`src/lib/auth/messages.ts`), `AuthForm` query wiring, and the middleware `isAuthFlowPath` exemption.
Tools: npm audit (prod), manual review (OWASP A01 access control, A07 auth/session, open redirect, account enumeration, content spoofing).

## Summary
| Severity | Open | Fixed | Accepted |
|---|---|---|---|
| Critical | 0 | 0 | 0 |
| High | 0 | 0 | 0 |
| Medium | 0 | 0 | 0 |
| Low | 1 | 1 | 0 |

No Critical or High findings — the release gate is not blocked.

## Findings

### F1: Login page reflected arbitrary `?error=` / `?notice=` text
- Severity: Low
- Status: Fixed
- Location: `src/app/login/page.tsx`, with the redirects in `src/app/auth/callback/route.ts`, `src/app/reset-password/page.tsx`, `src/lib/auth/actions.ts`
- Risk: The login page rendered whatever text was in the `error`/`notice` query string. An attacker could send a victim a link to the **real** site, e.g. `/login?notice=<reassuring-or-alarming text>`, and the victim would see attacker-chosen wording in a styled, legitimate-looking banner. React escapes HTML, so this is not script injection — it's content spoofing that aids phishing.
- How an attacker could use it: craft a link with convincing text ("Your account was locked, call this number…") pointing at the genuine login URL; the message appears to come from the app.
- Analogy: like a notice board where anyone can slip a note behind the glass — it looks official because of where it sits.
- Fix: Applied. Redirects now carry a short **code** (`expired_link`, `invalid_reset`, `password_updated`), and the login page resolves codes to a fixed allow-list of messages (`src/lib/auth/messages.ts`); unknown or crafted codes resolve to nothing. Covered by `messages.test.ts`; 1048 tests pass.

### F2: `/reset-password` is exempt from the 12-hour cap, so a stale-but-valid session can change the password without re-auth
- Severity: Low
- Status: Open (recommend future hardening; not blocking)
- Location: `src/lib/auth/session.ts` (`isAuthFlowPath` includes `/reset-password`), consumed by `src/lib/supabase/middleware.ts`
- Risk: The reset page is exempt from the ADR-0030 12-hour force-reauth so a password recovery (whose `last_sign_in_at` may be older than 12h) is not bounced out of the very flow meant to restore access. A side effect: a signed-in session that is **older than 12h but still cookie-valid** (browser never closed) is blocked from `/dashboard` yet can still reach `/reset-password` and set a new password. On a shared/unattended computer, someone could change the password within that window.
- How an attacker could use it: only with physical access to the victim's unlocked browser holding a live session that is >12h old. An attacker with that access already has a foothold; this narrows what the cap otherwise protected for the specific action of a password change.
- Analogy: the building locks the main office after hours (the 12h cap on `/dashboard`), but a side door into one room (`/reset-password`) was left on a different schedule so the recovery flow can get in.
- Proposed fix (ask): require the reset session to be **fresh** rather than merely present — e.g. drop `/reset-password` from the exemption once confirmed that a recovery exchange updates `last_sign_in_at` (so legitimate recovery still passes the cap), or re-prompt for recent authentication before `updateUser`. Deferred rather than changed now because tightening it risks breaking the legitimate recovery path (the immediate goal: getting the user back in).

## Areas reviewed and cleared
- **Account enumeration (A07).** `requestPasswordReset` returns one neutral message ("if an account exists…") on every path, including the missing-host fallback, so the form cannot reveal which emails are registered.
- **Open redirect (A01).** The callback forwards only through `safeNextPath`, which rejects non-root, protocol-relative (`//host`) and backslash (`/\host`) targets (unit-tested). The login `error`/`notice` params are now codes resolved to fixed text, never used as redirect targets.
- **Resetting another user's password.** `updatePassword` calls `updateUser` on the **currently authenticated** session only; it takes no user id from input, and the page requires a live session (`getUser`). There is no parameter an attacker could point at another account.
- **Recovery token handling.** The one-time `code` is exchanged server-side (`exchangeCodeForSession`); an invalid/expired code redirects to login. PKCE binds the code to the requesting browser (documented same-browser limitation, not a vuln).
- **Auth-path exemption vs. bypass.** `isAuthFlowPath` covers only `/login`, `/signup`, `/forgot-password`, `/reset-password`, and `/auth/*` — none of which expose protected data (the dashboard is unaffected and still capped), so the exemption is not an access-control bypass (beyond F2's narrow note).
- **Rate limiting.** `resetPasswordForEmail` is throttled server-side by Supabase.

## Observations (outside this task — not changed)
- **Dependency scan:** `npm audit --omit=dev` reports **0 vulnerabilities** in production dependencies; no dependencies were added.
- **Minimum password length** stays at 6 (Supabase default, shared with sign-up) — a pre-existing policy, not introduced here.
