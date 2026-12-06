---
status: accepted
date: 2026-12-05
decision-makers: Amanda Wolf
---

# 0032. Collapse the Career Profile into a single-page dashboard with a three-section nav

## Context and Problem Statement

[ADR-0027](0027-simplify-the-dashboard-navigation-into-four-primary-sections.md)
reduced the sidebar to **four** primary sections (Career Profile · Guided Flow ·
Evidence Library · Investigations) and said secondary destinations become in-page tabs.
Since then the Career Profile home (`/dashboard`) has accumulated enough signal —
an evidence-health roll-up, claims, target-role coverage, and an investigation queue —
that a tabbed hub makes a user click between tabs to assemble a picture that should be
readable at a glance. Separately, Investigations is an *action queue* derived entirely
from evidence-health signals, and evidence-health already surfaces an "Outstanding
investigations" KPI that deep-links to it — so a standing fourth sidebar section
duplicates a link the profile already offers.

This is an information-architecture decision for one Next.js + Supabase app, and it is
the foundation the four follow-on redesign cards (dashboard shell, career summary, top
demonstrated skills, differentiators) build against. It must not relocate data, rewrite
features, or break existing links (CLAUDE.md §5 process, minimal disruption). The
question: **should the Career Profile be one scannable page instead of a tabbed hub, and
should the sidebar carry three primary sections instead of four?**

## Decision Drivers

* Make the profile readable at a glance — the home page should answer "where do I
  stand?" without the user navigating between tabs.
* Keep the sidebar short and predictable so the shell stays legible (the same driver
  behind ADR-0027).
* Avoid two sibling destinations for the same thing — Investigations is reachable from
  the evidence-health KPI, so it need not also be a standing nav item.
* Preserve every existing route and deep link; this is a presentation change, not a data
  move or a route rewrite (CLAUDE.md anti-cargo-cult clause: no new table, migration, or
  stored state).
* Keep the decision discoverable so later work does not silently drift back toward tabs
  or re-add a fourth section.

## Considered Options

* Single-page dashboard with a three-section nav
* Keep the four-section nav and the tabbed Career Profile from ADR-0027
* Single-page dashboard but keep Investigations as a fourth sidebar section

## Decision Outcome

Chosen option: "Single-page dashboard with a three-section nav", with Investigations
reached from the evidence-health KPI, because it makes the profile scannable in one screen
and drops the one sidebar item that was already a second link to a place the page itself
surfaces — meeting the "readable at a glance", "short sidebar", and "one dataset, one
destination" drivers at once, while leaving every route and page in place.

1. **The Career Profile (`/dashboard`) becomes a single-page dashboard.** Instead of a
   tabbed hub, one page composes a summary band, evidence-health KPIs, claims,
   target-role coverage, and top investigations. The sections themselves are built by the
   four follow-on cards; this ADR records only the IA decision they build against.
2. **The sidebar carries three primary sections**, in order: **Career Profile**
   (`/dashboard`), **Guided Flow** (`/dashboard/flow`), **Evidence Library**
   (`/dashboard/projects`).
3. **Investigations leaves the sidebar but stays reachable.** The evidence-health
   "Outstanding investigations" KPI deep-links to `/dashboard/investigations`, which
   remains a working route and page. Only the sidebar entry is removed; nothing is
   orphaned.
4. **Supersedes the NAV-COUNT clause of ADR-0027 only.** ADR-0027's decision that the
   shell has *four* primary sections is replaced by three. Everything else in ADR-0027
   stands: routes are preserved, old paths still resolve, secondary destinations compose
   existing pages, and "one dataset, one destination" still holds (indeed this decision
   extends it — Investigations is no longer both a KPI target and a sidebar item).
5. **No backend change.** No table, no migration, no model path, no new stored state;
   this decision lives in `src/lib/nav/sections.ts`, the dashboard page composition
   (later cards), and the already-present evidence-health deep link.

### Consequences

* Good, because the profile home answers "where do I stand?" in one scannable screen
  rather than behind tabs, which is the point of a career *dashboard*.
* Good, because three primary sections is shorter and more predictable than four, and the
  one item removed was already duplicated by an evidence-health KPI.
* Good, because the change is additive and low-risk: `/dashboard/investigations` and
  every other route keep resolving, so no bookmark or internal link breaks.
* Bad, because Investigations loses its always-visible sidebar entry, so it is now one
  hop behind the evidence-health KPI rather than one click from anywhere. Mitigated
  because the KPI is on the dashboard home a user lands on, and the route still works for
  bookmarks.
* Bad, because a single page can grow dense as the four content sections land; mitigated
  by treating each section as its own card with its own design pass, and by revisiting if
  the page stops being scannable.

### Confirmation

Enforced by review plus the nav unit test, not by a regex fitness function. The
structural invariant — exactly three primary sections, in order — is asserted directly in
`src/lib/nav/sections.test.ts`, which is a truer check than a forbidden string and fails
loudly in CI if a fourth section is re-added. The "nothing orphaned" invariant (the
`/dashboard/investigations` deep link still resolves) is covered by the evidence-health
build and its tests. As in ADR-0027, a brittle regex is deliberately not added: the
meaningful invariants are structural and routing-level, not a banned token.

## Pros and Cons of the Options

### Single-page dashboard with a three-section nav

* Good, because it makes the profile scannable in one screen and shortens the sidebar.
* Good, because it removes the only sidebar item that duplicated an evidence-health KPI
  link, without orphaning the route.
* Good, because it is additive — routes stay, so nothing breaks.
* Bad, because Investigations is one hop (via the KPI) instead of one click from the nav.

### Keep the four-section nav and the tabbed Career Profile from ADR-0027

* Good, because it is zero work and already shipped.
* Bad, because the profile stays a tabbed hub the user must click through to read, which
  is exactly what the redesign is trying to fix.
* Bad, because it keeps a fourth sidebar item that merely re-links a place the
  evidence-health KPI already points to.

### Single-page dashboard but keep Investigations as a fourth sidebar section

* Good, because the profile still becomes scannable in one screen.
* Bad, because it leaves the sidebar at four items and keeps two routes to the same
  destination (KPI and sidebar), against the "one dataset, one destination" driver.

## More Information

Supersedes the nav-count clause of
[ADR-0027](0027-simplify-the-dashboard-navigation-into-four-primary-sections.md)
(four primary sections → three); the rest of ADR-0027 stands and ADR-0027 links forward
to this record. Relates to
[ADR-0024](0024-present-gap-verdicts-in-four-categories-and-route-unverified.md)
(the gap verdicts the dashboard's coverage section presents) and
[ADR-0026](0026-compose-the-agents-with-a-thin-supervisor-fsm-over-existing-entry-points.md)
(the Guided Flow this nav keeps as its own section). The four follow-on cards (dashboard
shell, career summary, top demonstrated skills, differentiators) build the page's content
against this IA. Revisit if a user research signal shows the single page is too dense to
scan, or if a case for a fourth primary section returns — that is the signal to rethink
the grouping rather than extend it.
