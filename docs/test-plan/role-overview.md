# Test plan: Role Overview

Status: Approved (2026-11-29)
Size: Medium
Design: design-reviewed and approved in chat 2026-11-29 (cards: build order 42–44). No design doc file; this plan is the written spec for the tests.

> **Scope refinement vs. the approved design (please confirm).** During test planning the
> title-match rule gained a third outcome. The resolver now returns one of:
> - **linked** — resolved directly via `source_occupation_code`, or by an *exact,
>   case-insensitive* match on the job-function name or an alias → show framework detail.
> - **suggested** — no exact match, but a fuzzy "closest match" clears a confidence
>   threshold (e.g. "Sr. Product Manager" → "Product Manager") → show a **confirm prompt**,
>   not the detail, until the user accepts.
> - **none** — no match (or fuzzy below threshold) → fall back to saved requirements.
>
> Accepting a suggestion **persists** the chosen `source_occupation_code` on the role (a
> small, naturally-idempotent write: `SET source_occupation_code = slug`, RLS-scoped) so
> the role is remembered and never re-prompts. This adds one mutation to the otherwise
> read-only feature, gated by explicit user accept (the app's HITL pattern). Cards 42 and
> 43 and a one-line ADR note will be updated to match before building.

## Project choices
- Framework: **Vitest** — already the project's test runner; pure logic is unit-tested with canned inputs and injected fakes (as in `src/lib/target-roles/occupation.test.ts`, `matching.test.ts`, `mappers.test.ts`), and client components use React Testing Library (the existing jsdom/@testing-library setup). No new tooling.
- External services: **Supabase is never hit in tests.** All reads/writes go through the `TargetRoleRepository` interface (Dependency Inversion); unit and integration tests inject an in-memory fake repository. `reference_items` rows (source `techfleet-spf`) are represented as fixture payloads mirroring the real job-function/entity shapes. No database, no network, no real account (Rule 1).

## Critical paths
Each must reach 100 percent coverage.
- **Framework-link resolver (all branches):** stored code → linked; exact title → linked; exact alias → linked; fuzzy ≥ threshold → suggested; nothing → none. A wrong branch shows the wrong role or wrongly hides detail, so every branch is covered.
- **Exact-before-fuzzy precedence:** an exact match must never be downgraded to a "confirm?" prompt.
- **No-framework-match fallback:** a `none` result shows only the saved requirements — never an error, never empty framework section headers.
- **HITL confirm-before-persist:** a `suggested` match is never treated as confirmed, and the `source_occupation_code` write happens only on an explicit accept (and never on reject).
- **Ownership / RLS:** overview reads and the confirm-write are scoped to the signed-in user; another user's role is never read or written.

## Unit tests
- Resolver — role with a `source_occupation_code` for a job-function → `linked` to that job-function: proves stored links win first.
- Resolver — title "Product Manager" (no stored link) exact-matches "Product Manager" ignoring case → `linked`: proves case-insensitive exact name match.
- Resolver — title matches a job-function alias (not its name) → `linked`: proves alias matching via "Other Job Titles You May See in the World".
- Resolver — "Sr. Product Manager" (no exact match) scores above threshold against "Product Manager" → `suggested` carrying that closest candidate: proves the near-miss suggestion.
- Resolver — unrelated title below threshold → `none`: proves clean no-match.
- Resolver — a title that both exact- and fuzzy-matches → `linked` (exact wins): proves precedence.
- Resolver — deterministic pick when two job-functions tie on the fuzzy score: proves stable, repeatable output.
- Mapper — hydrate each section (Duties, Activities, Skills, Deliverables, Milestones) to label + description from reference rows: proves the view-model is built from real data.
- Mapper — show **all** items, de-duplicated case-insensitively, deterministic order: proves no cap and no dupes.
- Mapper — a section with no entries → empty list (no error): proves empty sections are safe.
- Mapper — a `{slug,label}` whose slug is missing from `reference_items` → that item is omitted from its section: proves missing reference rows don't crash hydration.
- Card summary — derive the collapsed card's source badge/summary and requirement count from a role's requirements: proves the card shows a summary without the full list.

## Integration tests
- Build overview for a stored-link role (fake repo) → `linked` with all five sections populated plus the saved requirements: proves resolver + repository + mapper work together.
- Build overview for an unlinked exact-title role → `linked` with full sections: proves title resolution end-to-end through the module.
- Build overview for a fuzzy-only role → `suggested` with the closest candidate and **no** confirmed framework detail: proves the confirm gate holds before accept.
- Accept a suggestion → the module persists `source_occupation_code` via the repository, then returns a `linked` overview; a second accept is a no-op overwrite (idempotent): proves confirm-to-persist and safe double-submit.
- Reject a suggestion → no write occurs and the result falls back to saved requirements: proves reject has no side effect.
- Build overview for a no-match role → saved-requirements-only result with no framework sections: proves the fallback path.
- Confirm-write passes the owner's scope to the repository and never targets another user's role: proves ownership on the mutation.

## End-to-end tests
Not required (medium).

## Edge cases and errors
- Role with 0 requirements and no framework match → shows "0 requirements" and still opens its overview; no blank section headers.
- Resolved job-function with one empty section (e.g. no deliverables) → that section is empty, the others still render.
- Job-function slug present on the role but missing from `reference_items` → item omitted from its section; if *all* sections end up empty, degrade to the saved-requirements view.
- Reject on a suggested match → falls back to saved requirements, nothing written.
- Duplicate / double-clicked confirm → naturally-idempotent overwrite, no error, no duplicate link.
- Unknown or foreign role id on the overview page → 404; the module never leaks another user's role.
- Title that matches multiple job-functions equally → deterministic pick; no crash.

## Kanban cards
These are the **existing** feature cards (build order 42–44); tests are written first for each. No new cards are created — they are built test-first in order.
- **Role Overview: framework resolver & data module (build 42):** unit-test the resolver (all branches incl. `suggested`) and mappers, and integration-test the data module + confirm-to-persist with a fake repository, before writing the module.
- **Role Overview: read-only detail page (build 43):** cover the `linked` / `suggested` (confirm) / `none` rendering decisions and the 404/ownership behaviour via the data module, before building the page.
- **Role Overview: collapse target-role cards on the profile (build 44):** RTL-test the collapsed `TargetRoleCard` (title + count + source badge, links to overview, accessible label) before changing it.
