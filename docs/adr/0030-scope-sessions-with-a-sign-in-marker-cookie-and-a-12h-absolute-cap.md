---
status: accepted
date: 2026-12-01
decision-makers: Amanda Wolf
---

# 0030. Scope sessions with a per-sign-in marker cookie and a 12-hour absolute cap

## Context and Problem Statement

Today a signed-in user effectively never has to log in again. Auth lives in Supabase
cookies via `@supabase/ssr`; [middleware.ts](../../src/middleware.ts) calls `getUser()` on
every request, which silently refreshes the access token, and the refresh token keeps
rotating. The session therefore survives tab closes **and** full browser restarts for up to
the library's 400-day cookie lifetime.

The desired behaviour is the opposite: a user should re-authenticate (a) when they come back
to the app in a **fresh browser session** (e.g. after closing the browser), and (b) after a
fixed amount of time regardless of activity. This is explicitly **not** an idle-activity
timer with a countdown and warning dialog — that approach was considered and dropped (the
retired "idle session-timeout policy" backlog cluster), because it adds client machinery
(timers, cross-tab sync, a provider, a dialog) for a guarantee we can get server-side.

A complication surfaced during build: `@supabase/ssr` (v0.12.7) **hardcodes** a 400-day
`maxAge` on the browser-side auth-cookie write ([cookies.js:224](../../node_modules/@supabase/ssr/dist/module/cookies.js),
`maxAge: DEFAULT_COOKIE_OPTIONS.maxAge`, applied after any caller-supplied option). So the
intuitive fix — "strip `maxAge`/`expires` so the auth cookie becomes a session cookie" —
cannot hold: the browser client re-persists a 400-day cookie whenever it refreshes a token.
Any mechanism that depends on the Supabase auth cookie being session-scoped is unreliable.

## Decision Drivers

* Re-auth on return to a fresh browser session, and a hard time cap — both server-enforced
* Do not depend on `@supabase/ssr` cookie internals we cannot override
* No idle timer, no client-side countdown/provider/dialog (anti-cargo-cult: don't build the
  machinery the dropped approach needed)
* Keep the gate logic pure and unit-tested; keep the middleware a humble wrapper (R3)
* Add no table, no migration, no new identity surface
* Leave email+password and RLS exactly as they are

## Considered Options

* A — A session-scoped **marker cookie** we own, set only at sign-in, checked in middleware,
  plus a 12-hour absolute cap from `last_sign_in_at`
* B — Strip `maxAge`/`expires` from Supabase's auth cookies to make them session cookies
* C — Idle-activity timer: client idle hook + warning dialog + cross-tab sync + session cap
* D — Shorten the Supabase JWT / refresh-token lifetime in the Supabase dashboard

## Decision Outcome

Chosen option: **A — a sign-in marker cookie plus a 12-hour absolute cap**, because it is
fully under our control, needs no client machinery, and does not rely on the library's cookie
behaviour.

1. **Marker cookie (browser-close re-auth).** A session-scoped cookie `cea-auth-active=1`
   (no `maxAge`/`expires`, `httpOnly`, `sameSite=lax`, `secure` in production, `path=/`) is set
   **only** by a successful sign-in — the `login` and `signup` Server Actions now, and the
   Google `/auth/callback` route in Phase 2. Because it has no stored expiry, the browser drops
   it when the browser session ends. In middleware, if Supabase reports a user **but the marker
   is absent**, the session is from a closed browser → force re-auth. The marker is a presence
   flag only: it carries no identity and grants nothing — the real authority stays Supabase's
   cookie + RLS — so it is not a new attack surface.

2. **12-hour absolute cap (time-based re-auth).** A constant `SESSION_MAX_AGE_MS = 12h`. In
   middleware, after the existing `getUser()`, compare `now - Date.parse(last_sign_in_at)`
   against it. `last_sign_in_at` comes from Supabase's server-side user record and is **not**
   bumped by silent token refreshes, so it is a tamper-resistant "when did you actually sign
   in" stamp. Over the cap → force re-auth.

3. **Force re-auth = sign out + redirect.** On either trigger the middleware calls
   `supabase.auth.signOut()` (clearing the Supabase cookies), deletes the marker, and redirects
   to `/login` — except when the request is already for `/login`, where it clears cookies and
   returns without redirecting (no loop). The existing per-page `getUser()` guards are
   unchanged.

4. **Pure, humble logic.** `src/lib/auth/session.ts` holds pure helpers —
   `isSessionExpired(lastSignInAt, now, maxAgeMs)`, `shouldForceReauth({ hasActiveMarker,
   lastSignInAt, now, maxAgeMs })`, `sessionMarkerCookieOptions(isProduction)`, and the two
   constants — unit-tested with canned inputs. The middleware only wires them (Humble Object).

Option B is rejected as unreliable (the hardcoded 400-day browser write). Option C is rejected
as the dropped idle-timer approach — more code for a weaker, activity-coupled guarantee. Option
D is rejected because the Supabase JWT lifetime is a blunt global knob that also affects token
refresh cadence and cannot express "re-auth on browser close".

### Consequences

* Good, because both guarantees are server-enforced and independent of `@supabase/ssr` cookie
  internals; closing the browser or passing 12h reliably forces a fresh sign-in.
* Good, because there is no idle timer, provider, dialog, cross-tab sync, table, or migration —
  one cookie and two pure predicates.
* Good, because all decision logic is pure and unit-tested; the middleware stays thin.
* Bad, because every sign-in path must remember to set the marker (login, signup, and the
  Phase 2 Google callback); a path that forgets it would force re-auth on the next request. A
  unit test on each action guards this.
* Neutral, because an expired or browser-closed session costs one extra login; by design.
* Neutral, because the marker adds one small first-party cookie. It is strictly necessary
  (session management), so it needs no cookie-consent opt-in; behavioural analytics, if added
  later, would be a separate consent-gated concern.

## Rules & specs touched

* **R3** (agentic-runtime-defenses) — SOLID / Humble Object / DI / TDD: session logic is a pure
  module behind the middleware wrapper, unit-tested to full branch coverage.
* **R2** (distributed-systems-structural-rules) — session/auth boundary; no new table, RLS
  ownership unchanged.
* Supersedes the retired "idle session-timeout policy" backlog idea (never an ADR). Google OAuth
  sign-in is Phase 2 and will reuse the marker from its callback route.
