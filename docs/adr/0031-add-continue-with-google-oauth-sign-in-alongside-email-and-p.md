---
status: accepted
date: 2026-12-03
decision-makers: Amanda Wolf
---

# 0031. Add Continue with Google OAuth sign-in alongside email and password

## Context and Problem Statement

The app has email+password auth (Supabase). In practice this let one person accumulate
four separate accounts (`wolf.amanda.n@gmail.com`, an Outlook address, a throwaway, and
`a.nicole.wolf@gmail.com`) because each manual sign-up is a new identity, which caused a
lock-out and confusion. A "Continue with Google" option gives one stable, verified
identity and removes a password to remember. [ADR-0030](0030-scope-sessions-with-a-sign-in-marker-cookie-and-a-12h-absolute-cap.md)
already anticipated this: the shared [`/auth/callback`](../../src/app/auth/callback/route.ts)
route exchanges an OAuth code and sets the session marker. The question: how do we add
Google sign-in without a second identity system, a second callback, or a committed secret?

## Decision Drivers

* One consistent identity per person; keep email+password too (add, don't replace)
* Reuse the existing `/auth/callback` route so OAuth inherits the ADR-0030 marker + 12h cap
* The Google client secret must never enter the repo or env files in the repo
* SSR-safe: no client-side provider SDK; keep SDK calls in a thin wrapper, logic in pure helpers (R3)
* No new table, no migration, RLS and session policy unchanged

## Considered Options

* A — Supabase Google provider, Server-Action-initiated, reusing `/auth/callback`
* B — Client-side `signInWithOAuth` called directly from the browser button
* C — A custom Google OAuth integration bypassing Supabase auth

## Decision Outcome

Chosen option: "A — Supabase Google provider, Server-Action-initiated, reusing `/auth/callback`",
because it adds one provider to the existing identity system, keeps every secret in the
Supabase dashboard, and inherits the session policy and callback we already built.

1. **Provider in Supabase, secret in the dashboard only.** Google is enabled in
   Authentication → Providers. The Google Cloud OAuth client's ID and **secret** are
   pasted into the Supabase dashboard and live only there. Nothing Google-secret is
   committed, and no new `NEXT_PUBLIC_*` or repo env var is introduced.

2. **Server-Action-initiated PKCE flow.** A new `signInWithGoogle` Server Action in
   [`src/lib/auth/actions.ts`](../../src/lib/auth/actions.ts) calls
   `supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } })`
   where `redirectTo` is `<origin>/auth/callback?next=/dashboard`. The action then
   `redirect()`s the browser to the returned `data.url`. This keeps the SDK call on the
   server (consistent with the rest of auth) and needs no client Supabase instance.

3. **Reuse `/auth/callback`.** Google returns the user to the existing callback, which
   already runs `exchangeCodeForSession` + `setSessionMarker()`. So a Google session
   automatically gets the ADR-0030 marker cookie and the 12-hour absolute cap, identical
   to email+password. **No second callback is built.**

4. **Pure, humble logic.** The one branch worth isolating — building `redirectTo` from the
   request host/proto and a safe `next` — lives in a pure helper in
   [`src/lib/auth/oauth.ts`](../../src/lib/auth/oauth.ts), unit-tested with canned inputs
   (missing host, http vs https, next encoding). The Server Action stays a thin wrapper.

5. **Button in the shared `AuthForm`.** A "Continue with Google" button renders on both
   login and signup via an optional prop, matching the design system and WCAG AA contrast.

Logout (`signOut` + `clearSessionMarker`) and the middleware force-reauth are
provider-agnostic — they act on the Supabase session + marker — so they work unchanged
for OAuth sessions.

### Consequences

* Good, because one verified Google identity replaces repeated manual sign-ups, while
  email+password still works for anyone who prefers it.
* Good, because the OAuth session reuses the ADR-0030 marker + 12h cap and the existing
  callback — no new session surface, table, or migration.
* Good, because the client secret never touches the repo; a CI rule (below) blocks the
  Google secret prefix from ever being committed.
* Bad, because sign-in now depends on Google's OAuth availability and on dashboard config
  (provider enabled, redirect URI correct) that lives outside the repo and can't be
  unit-tested — a misconfiguration surfaces only at runtime as a failed callback.
* Neutral, because two users with the same email across providers are linked per Supabase's
  account-linking settings; we rely on Supabase's default identity handling, not our own.

### Confirmation

The pure `redirectTo` helper is unit-tested to full branch coverage; an `AuthForm` component
test asserts the Google button renders and points at the OAuth action. A security review
(`docs/security/2026-12-03-google-oauth.md`) covers the flow. The rule below fails CI if a
Google client secret is ever committed.

```adr-rules
[
  {"id": "no-google-client-secret",
   "description": "A Google OAuth client secret (GOCSPX- prefix) must never be committed; it lives only in the Supabase dashboard.",
   "files": ["src/**/*", "docs/**/*", "*.env*", ".env*"],
   "forbid": "GOCSPX-[A-Za-z0-9_-]+",
   "allow_in": []}
]
```

## Pros and Cons of the Options

### A — Supabase Google provider, Server-Action-initiated, reusing `/auth/callback`

* Good, because it extends the existing identity system instead of adding a second one.
* Good, because the secret stays in the dashboard and the session policy/callback are reused.
* Bad, because it couples sign-in to correct out-of-repo dashboard configuration.

### B — Client-side `signInWithOAuth` from the browser button

* Good, because it is slightly less code (no Server Action round-trip).
* Bad, because it needs a browser Supabase client and diverges from the server-centric auth
  pattern used everywhere else, and is harder to keep the redirect logic pure/tested.

### C — Custom Google OAuth integration (our own client + user table)

* Good, because it offers maximum control over the token exchange and identity model.
* Bad, because it duplicates what Supabase auth already does, adds a token-exchange attack
  surface and a user table, and would require handling the secret ourselves — directly
  against the "secret stays in the dashboard" and "no new table" drivers.

## More Information

Builds on [ADR-0030](0030-scope-sessions-with-a-sign-in-marker-cookie-and-a-12h-absolute-cap.md)
(session marker + 12h cap, which named Google OAuth as the Phase 2 reuse of the callback).
The Google Cloud Console OAuth client and the Supabase provider toggle are set up by the
user; step-by-step instructions ship with the implementing PR. Revisit if the residency
adds more OAuth providers (the button would generalise) or if Supabase changes its
account-linking defaults.
