---
status: accepted
date: 2026-11-29
decision-makers: Amanda Wolf
---

# 0028. Resolve a target role to its framework job-function for the role overview

## Context and Problem Statement

The new Role Overview (CEA Backlog cards, build order 42–44) shows the Skills & Practices
Framework's deeper representation of a target role — its Duties, Activities, Skills,
Deliverables, and Milestones — hydrated from the already-loaded `reference_items`
(source `techfleet-spf`). To show that detail, the overview must know **which framework
job-function a saved target role represents**.

A target role only stores that link (`target_roles.source_occupation_code`) when it was
created from the title typeahead (see [ADR-0011](0011-classify-evidence-against-role-requirements-with-a-grounded-four-verdict-schema.md)
context and `src/lib/target-roles/`). A role created by pasting a job description has
`source_occupation_code = null`, so there is no stored link — even though its title
(e.g. "Product Manager") names a real job-function and the framework data for it already
exists. An O*NET-derived role is linked to an occupation, not a framework job-function.

The question: **how should the overview decide which framework job-function a role maps
to, for roles that have no stored link, without inventing data or silently showing the
wrong role?**

## Decision Drivers

* Show real framework detail for as many roles as possible, including paste-path roles.
* Never silently attach the wrong job-function to a role.
* Degrade gracefully: a role that matches nothing still shows its own saved requirements.
* Pure reads over existing `reference_items`; no migration, no new table, no AI
  (CLAUDE.md anti-cargo-cult clause). The only write is the existing nullable column.
* Keep the matching logic pure and unit-testable (R3 §3 SOLID / Humble Object, in force).
* Respect the HITL principle (R1, ACTIVE): a side effect follows an explicit accept.

## Considered Options

* Stored code → exact title/alias → **confirm-gated fuzzy suggestion** → fall back
* Stored code → exact title/alias only → fall back (no fuzzy at all)
* Stored code → **auto-apply** the best fuzzy match (no confirmation)
* Backfill `source_occupation_code` for every role up front via a migration/script

## Decision Outcome

Chosen option: **"Stored code → exact title/alias → confirm-gated fuzzy suggestion →
fall back"**, because it covers the common paste-path role (whose title names a real
job-function) while never attaching a guessed role without the user's say-so.

A pure resolver (`src/lib/target-roles/overview.ts`) returns one of three outcomes:

1. **linked** — the role has a `source_occupation_code` that matches a job-function, **or**
   its title matches a job-function name or alias **exactly (case-insensitive)**. The
   overview shows the framework detail directly.
2. **suggested** — no exact match, but a fuzzy token-overlap score against the
   job-functions' names and aliases clears a threshold (reusing the tokeniser approach in
   `matching.ts`; e.g. "Sr. Product Manager" → "Product Manager"). The overview shows a
   **"closest match — is this right?"** prompt, **not** the detail.
3. **none** — nothing clears the threshold. The overview shows only the role's saved
   requirements, exactly as the card does today.

**Confirming a suggestion persists the chosen `source_occupation_code` on the role** (a
single `UPDATE ... SET source_occupation_code = $slug`, RLS-scoped), so the role is
remembered and never re-prompts. This write is reached only from an explicit user accept
(HITL): resolving and hydrating never write. It is a natural-idempotent absolute
overwrite, so no `processed_requests` dedupe row is needed (R2 §2.2 matrix — "Natural
Idempotency"). Reject performs no write and falls back to the saved requirements.

The overview itself is otherwise **read-only** over `reference_items`: no migration, no
new table (the `source_occupation_code` column already exists).

### Consequences

* Good, because paste-path roles whose titles name a real job-function (the common case)
  get full framework detail with no data entry.
* Good, because a guessed (fuzzy) match is never treated as truth — the user confirms it,
  and only then is it saved.
* Good, because unmatched roles degrade cleanly to their saved requirements; nothing
  breaks and no empty framework sections are shown.
* Good, because the resolver and section mappers are pure and fully unit-tested; the
  Supabase access sits behind a thin repository interface mockable in tests.
* Bad, because a near-miss adds one confirmation step before the detail appears. Mitigated
  because it happens at most once per role (the confirmed link is persisted).
* Bad, because the overview now carries one mutation (the confirm write), so it is no
  longer strictly read-only. Mitigated by keeping it HITL-gated, RLS-scoped, and
  naturally idempotent.

### Confirmation

Enforced by review plus the test plan (`docs/test-plan/role-overview.md`): unit tests
cover every resolver branch (stored / exact / alias / suggested / none) and exact-beats-
fuzzy precedence; integration tests assert that a `suggested` result shows no confirmed
detail, that accept persists the link (and is idempotent on repeat), and that reject
writes nothing. The resolver/mapper stay pure (no SDK import); the repository stays a
thin wrapper.

## Pros and Cons of the Options

### Stored code → exact title/alias → confirm-gated fuzzy suggestion → fall back

* Good, because it maximises coverage without ever auto-attaching a wrong role.
* Good, because it needs no migration and only the existing nullable column.
* Bad, because it adds a one-time confirmation for near-misses.

### Stored code → exact title/alias only → fall back (no fuzzy)

* Good, because it is the simplest and never guesses.
* Bad, because minor title variations ("Sr. Product Manager", "Product Mgr") lose their
  detail even though the role is obvious to a person.

### Stored code → auto-apply the best fuzzy match (no confirmation)

* Good, because it needs no extra UI and covers near-misses automatically.
* Bad, because it can silently show the wrong role's duties and deliverables — the exact
  failure the confirmation step exists to prevent.

### Backfill source_occupation_code for every role up front via a migration/script

* Good, because the overview would then always read a stored link.
* Bad, because it is a speculative data write across existing user rows, still has to
  guess the match (same risk, now without a human check), and adds migration/ops work the
  anti-cargo-cult clause tells us to avoid when a read-time resolve suffices.

## More Information

Realises the Role Overview feature approved 2026-11-29 (test plan:
`docs/test-plan/role-overview.md`). Builds on the matching approach in
`src/lib/target-roles/matching.ts` and the title-path derivation in `occupation.ts`.
Relates to [ADR-0027](0027-simplify-the-dashboard-navigation-into-four-primary-sections.md)
(the Career Profile → Target roles section this overview lives under). Revisit if
specializations (not just job-functions) need their own overview, or if the fuzzy
threshold proves too loose or too strict in use.
