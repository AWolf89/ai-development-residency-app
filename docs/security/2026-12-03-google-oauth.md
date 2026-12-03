# Security review: Continue with Google sign-in (ADR-0031)

Date: 2026-12-03
Mode: Task
Scope: The Google OAuth sign-in change on branch feat/google-oauth — the pure redirect-target builder (`src/lib/auth/oauth.ts`), the `signInWithGoogle` Server Action (`src/lib/auth/actions.ts`), the `oauth_failed` message code (`src/lib/auth/messages.ts`), the "Continue with Google" button (`src/components/AuthForm.tsx`), and the login/signup page wiring. The existing `/auth/callback` route is reused unchanged and is in scope only as the reuse boundary.
Tools: npm audit (prod), manual review (OWASP Top 10: A01 access control / open redirect, A02 cryptographic/secret handling, A07 auth & session, A09 logging, A10 SSRF/redirect; Server Action CSRF; Host-header injection; account-linking analysis).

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

- **No open redirect through `next` (A01/A10).** The `signInWithGoogle` action never reads a
  `next` parameter from the request — it calls `buildOAuthRedirectTo` with only the host and
  protocol, so the post-sign-in target is always the fixed `/dashboard`. The helper also runs
  any `next` it is given through `safeNextPath` (root-relative, same-origin only), and the
  reused `/auth/callback` route validates `next` a second time. There is no attacker-controlled
  redirect destination in this flow.
- **Host-header injection into `redirectTo` is contained by the Supabase allow-list.** The
  helper builds `redirectTo` from the request `Host`/`x-forwarded-proto` headers. A forged Host
  would produce a `redirectTo` on another origin, but Supabase only honours a `redirectTo` that
  matches its configured **Redirect URLs** allow-list (already set for the live app); a
  non-matching value makes the OAuth start fail closed (user is sent to `/login?error=oauth_failed`),
  it does not redirect the browser off-origin. This holds only while the allow-list contains no
  broad wildcard — worth keeping tight. Like a courier that will only deliver to addresses on a
  pre-approved list, a fake return address just gets the parcel refused.
- **Client secret never touches the repo (A02).** The flow uses Supabase's built-in Google
  provider; the Google client secret lives only in the Supabase dashboard. No secret, client ID,
  or token is read from or written to the repo or any `NEXT_PUBLIC_*` value. ADR-0031 adds a CI
  fitness rule that fails the build if a Google client-secret prefix (`GOCSPX-`) is ever
  committed. `npm audit --omit=dev` reports 0 vulnerabilities; no dependency was added.
- **PKCE integrity preserved (A07).** Supabase runs the Authorization Code + PKCE flow; the
  code verifier is cookie-bound to the browser that started sign-in, and the reused
  `/auth/callback` exchanges the one-time code server-side via `exchangeCodeForSession`. The
  Server Action only hands the browser the Supabase-built authorization URL; it mints no tokens
  itself.
- **Session handling is identical to email/password (A07).** A Google sign-in returns through
  the same `/auth/callback`, which calls `setSessionMarker()`, so the OAuth session gets the
  ADR-0030 session-scoped marker cookie and the 12-hour absolute cap with no new code. `logout`
  (`signOut` + `clearSessionMarker`) and the middleware force-reauth act on the Supabase session
  + marker and are provider-agnostic, so they work unchanged for OAuth sessions — confirmed by
  reading them.
- **Server Action CSRF (A01).** The Google button posts to a Next.js Server Action, which
  enforces a same-origin check on invocation. Starting an OAuth flow is also not a
  state-mutating action — the worst a forced submit does is bounce the user to Google's consent
  screen — so there is no CSRF-sensitive state change here.
- **No reflected text / information disclosure (A09).** A failed start redirects with a fixed
  `?error=oauth_failed` **code**, which the login page resolves to a known string via
  `authErrorMessage`; no attacker-supplied text is reflected onto the page, and the error does
  not reveal whether an account exists.

## Observations (outside this task - not changed)

- **Account linking relies on Supabase defaults + Google-verified email.** Whether a Google
  identity with the same email links to an existing email/password account is governed by
  Supabase's identity-linking settings, not by this code. Google verifies the email it returns,
  which is the usual safeguard against the OAuth "unverified email takeover" pattern. No code
  change; flagged so the dashboard setting is a conscious choice.
- **No error logging in the auth Server Actions (A09, defence-in-depth).** `signInWithGoogle`
  redirects on failure but logs nothing, matching the pre-existing `login`/`signup`/`logout`
  pattern in `actions.ts`. Left unchanged.
