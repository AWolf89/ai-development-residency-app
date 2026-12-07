---
status: proposed
date: 2026-12-07
decision-makers: Amanda Wolf
---

# 0033. Open a claim's record on click, instead of an inline history side-panel

## Context and Problem Statement

The claims panel on the single-page Career Profile (`/dashboard`) was first realised as an
**interactive two-column browser** ([ADR-0015](0015-model-a-claim-as-a-projection-over-decision-records.md)
data model, `docs/design/claims-evidence-profile.md` presentation): facet tabs filter a list
of claim cards, and selecting a card shows that claim's history and "used in" in a sticky
side-panel next to the list.

The agreed ADR-0032 redesign mockup
([ADR-0032](0032-collapse-the-career-profile-into-a-single-page-dashboard-wit.md)) draws the
same panel differently: a **single-column** list of claims where the right rail is given over
to target-role coverage, top investigations, and target roles — and the inline history panel
is gone. In the mockup, a claim is a scannable summary and clicking it is expected to open
that claim's record (where its full history and "used in" already live). The shipped app and
the mockup therefore disagree on one interaction: **what clicking a claim does.**

This is worth a recorded decision because it reverses a shipped presentation choice (the
inline side-panel) and changes what every claim card does on click.

## Decision Drivers

* Match the agreed ADR-0032 single-page mockup (one scannable screen; the right rail is
  coverage / investigations / target roles, not a per-claim history panel)
* Don't duplicate surfaces — a claim's full history and "used in" already have a home on the
  record page (`/dashboard/decision-records/[id]`)
* Keep the claims panel scannable: a short, expandable list, not a two-column browser
* No data-model change — a claim stays a projection over a decision record (ADR-0015 holds)
* Accessibility: a claim card is a single, keyboard-reachable link with a clear destination
* SOLID / Humble Object: list shaping stays a pure function; the component stays thin

## Considered Options

* Navigate to the record on click; remove the inline history side-panel
* Keep the inline side-panel (status quo)
* Open history in a dialog/drawer on click

Where each claim card is a link to `/dashboard/decision-records/[id]` (option 1); or clicking a
claim selects it and shows its history/"used in" beside the list (option 2, the shipped ADR-0015
behaviour); or history opens in an overlay instead of a side-panel (option 3).

## Decision Outcome

Chosen option: "Navigate to the record on click; remove the inline history side-panel", because
the decision record is already the single home for a claim's full history and "used in", so each
claim card becoming one link to its record realises the ADR-0032 mockup and removes a duplicate
surface rather than maintaining two places that show a claim's history. ADR-0015's data model
(claim = projection over `decision_records`) is retained; only its inline-panel presentation is
superseded.

1. **The claim card is a link.** The whole card navigates to
   `/dashboard/decision-records/[id]` (through the theme's `LinkBehaviour`, so it is Next
   client-side navigation and keyboard-reachable). The card keeps its title, status chip,
   decision line, and source/date line.
2. **The side-panel is removed.** `HistoryPanel`, the selected-claim state, and the two-column
   layout go; the panel's history and "used in" content is unchanged on the record page, which
   is now the single home for it.
3. **The list is a short, expandable preview.** The facet-filtered list shows a capped number
   of claims (default 5) with a "See all N" control and a "+ N more claims — &lt;titles&gt;"
   footer, matching the mockup. Shaping the preview is a pure function
   (`buildClaimsPreview`), unit-tested to the floor.
4. **ADR-0015 is unchanged.** A claim is still a projection over a decision record; only the
   *presentation* of the claims panel changes. This ADR refines the presentation realised from
   ADR-0015 / `claims-evidence-profile.md`; it does not revoke ADR-0015's data model.

### Consequences

* Good, because the screen matches the agreed mockup: one scannable claims column, the right
  rail free for coverage / investigations / target roles.
* Good, because a claim's history and "used in" live in exactly one place (the record), so
  there is no second surface to keep consistent.
* Good, because each claim is now a plain link with a clear destination — simpler to use with
  a keyboard and a screen reader than a select-to-reveal side-panel.
* Good, because the preview shaping is a pure, unit-tested function; the component stays thin.
* Bad, because seeing a claim's history now takes a navigation rather than a click-in-place;
  the record page is one step away instead of beside the list.
* Neutral, because the "used in" and version history themselves are unchanged — only where they
  are shown moves from the dashboard panel to the record page.

## More Information

Realises the claims panel of
[ADR-0032](0032-collapse-the-career-profile-into-a-single-page-dashboard-wit.md). Refines the
presentation first realised from
[ADR-0015](0015-model-a-claim-as-a-projection-over-decision-records.md) and
`docs/design/claims-evidence-profile.md`; ADR-0015's data model (a claim is a projection over
a decision record) is retained. Tracked as CEA Backlog card #50. The per-claim skill-tag chips
in that card build on the Top-demonstrated-skills skill filter (build order 47) and are a
follow-up once that lands on `main`. Status `proposed` pending the user's "approved".
