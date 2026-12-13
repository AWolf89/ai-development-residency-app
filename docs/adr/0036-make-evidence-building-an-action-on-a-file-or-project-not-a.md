---
status: proposed
date: 2026-12-13
decision-makers: Amanda Wolf
---

# 0036. Make evidence-building an action on a file or project, not a nav destination

## Context and Problem Statement

The same agents can be invoked from three overlapping surfaces today. The guided flow
(ADR-0026, made project-capable by [ADR-0035](0035-make-the-project-the-unit-of-the-guided-flow.md))
is a top-level **nav destination** ("Guided Flow"); the Sources page shows **loose per-file
buttons** that invoke the same agents one at a time (`Analyze`, `Propose records`,
`Check for conflicts`); and Sources also has a **library-wide `Analyze all`** across every
file. The flow was added *alongside* the manual buttons, never instead of them. The sidebar
also mixes a verb ("Guided Flow") with nouns ("Career Profile", "Evidence Library"). Because
no rule governs **where an action lives**, each new agent has added another button or surface,
and the information architecture churns with every feature.

The question: **where should evidence-building actions live — so each agent has one canonical
invocation, the nav stays predictable, and new agents stop forcing IA changes?**

## Decision Drivers

* One canonical path per agent; running a single step by hand is an *override*, not a parallel
  primary surface.
* The nav should hold **nouns** (things the user has) — not **verbs** (actions) — for a
  predictable mental model.
* Batch runs only where files **cohere** — inside a project — never library-wide: a
  library-wide batch pays the full cost (R3 caps / multiplicative decay) for none of the
  cross-file synthesis (consistent with ADR-0035).
* Every side effect still passes its agent's own accept-only HITL gate (R1, ACTIVE) — unchanged.
* Minimise future churn: a new agent must have a deterministic home (a flow step) with no new
  nav item and no new scattered button.
* Keep the power-user affordance to run one step in isolation (debugging), rather than deleting it.

## Considered Options

* Verbs-on-nouns: the flow is an action on a file or project; single steps demote to an override; no library-wide batch
* Keep the current mix: a Guided Flow nav item, loose per-file buttons, and a library-wide Analyze all
* Remove every manual entry point so the flow is the only way to run any agent

## Decision Outcome

Chosen option: "Verbs-on-nouns: the flow is an action on a file or project; single steps demote to an override; no library-wide batch", because it gives each agent one canonical path and a predictable nav while keeping the power-user override, and it states the one rule that stops the IA churning.

Concretely:

1. **"Guided Flow" leaves the sidebar.** It becomes a primary **"Build evidence"** action on a
   file and on a project. The nav holds nouns only (Career Profile, Evidence Library). The
   `/dashboard/flow` wizard route stays as the surface the action opens; it is no longer a
   destination you navigate to cold.
2. **One verb at two scopes:** *Build evidence (project)* — the recommended path, the
   project-scoped flow of ADR-0035 — and *Build evidence (file)* for a single file. There is
   **no** library-wide batch.
3. **The three loose per-file buttons collapse into a `⋯` "run one step" override** on the
   file (reconcile / propose / analyze / review individually). Kept for debugging and power
   use; demoted from primary.
4. **`Analyze` becomes step 0 of the flow** (the File Analysis / tagging pipeline, ADR-0020),
   so the flow's terminal map is never mysteriously empty (the Gap Check is fed by those tags).
   **`Analyze project`** survives as the project-scoped tag-only single-step — the one batch
   that is allowed, because a project's files cohere (this is the project-scope member of the
   override in point 3).
5. **The library-wide `Analyze all` on Sources is removed.** To batch, a user assigns files to
   a project and builds there.

This **amends the nav item set** decided in
[ADR-0027](0027-simplify-the-dashboard-navigation-into-four-primary-sections.md) and
[ADR-0032](0032-collapse-the-career-profile-into-a-single-page-dashboard-wit.md) — it removes
the Guided Flow destination because the flow is now an action — but it does **not** supersede
their navigation philosophy (few primary noun sections), which stands.

### Consequences

* Good, because each agent now has one canonical invocation (the flow), the nav is predictable
  (nouns only), and batch runs only where it pays off — so a new agent slots in as a flow step
  with no new nav item or scattered button. That rule is what stops the IA churn.
* Good, because the power-user single-step access is retained via the `⋯` override — nothing is
  lost, only demoted.
* Good, because removing the library-wide `Analyze all` removes a costly, low-value action and
  nudges users to group files into projects, which is exactly where synthesis happens.
* Bad, because users who learned the three per-file buttons must relearn the `⋯` override, and
  a demoted action is less discoverable than a button in the row.
* Bad, because it touches several surfaces at once (sidebar, Sources rows, project page), so it
  is a cross-cutting UI change rather than a localised one.
* Bad, because it amends the nav decided in ADR-0027/0032, so the three nav ADRs must now be
  read together to know the current nav.

### Confirmation

Component tests (RTL + jsdom) assert: the sidebar renders **no** "Guided Flow" item; a file
row renders a primary **"Build evidence"** and **no** loose `Analyze` / `Propose records` /
`Check for conflicts` buttons (those live under the `⋯` override); the Sources page renders
**no** library-wide `Analyze all`; the project page renders **"Build evidence"** and
**"Analyze project"**. The orchestrator's `STEP_ORDER` is asserted to begin with the analyze
step. Review enforces the standing rule — a new agent is added as a flow step, never as a new
nav item or a new primary button.

## Pros and Cons of the Options

### Verbs-on-nouns: the flow is an action on a file or project; single steps demote to an override; no library-wide batch

* Good, because it gives one canonical path per agent and a nouns-only nav, and names the rule
  that stops future IA churn.
* Good, because it keeps the single-step override for debugging and the project-scope batch
  (`Analyze project`) where batch is worthwhile.
* Good, because dropping the library-wide batch removes cost-without-synthesis and reinforces
  the project as the unit (ADR-0035).
* Bad, because it is a cross-cutting UI change and demotes controls some users already know.

### Keep the current mix: a Guided Flow nav item, loose per-file buttons, and a library-wide Analyze all

* Good, because it ships nothing and breaks no muscle memory.
* Bad, because it is the status quo that caused the churn: three surfaces for the same agents,
  a verb in a nav of nouns, and a library-wide batch that costs much and synthesises nothing.
* Bad, because every future agent keeps adding another button or surface.

### Remove every manual entry point so the flow is the only way to run any agent

* Good, because it is the simplest possible rule — one way to do anything.
* Bad, because it deletes the power-user ability to re-run a single step in isolation, which is
  genuinely useful for debugging a bad tag or a bad proposal.
* Bad, because it forces the full flow even when the user wants only one cheap step (e.g. just
  re-tag a file).

## More Information

Builds on [ADR-0035](0035-make-the-project-the-unit-of-the-guided-flow.md) (the project is the
flow's unit) and [ADR-0026](0026-compose-the-agents-with-a-thin-supervisor-fsm-over-existing-entry-points.md)
(the thin orchestrator). Amends the nav item set of
[ADR-0027](0027-simplify-the-dashboard-navigation-into-four-primary-sections.md) and
[ADR-0032](0032-collapse-the-career-profile-into-a-single-page-dashboard-wit.md). Relates to
[ADR-0034](0034-make-the-project-page-an-evidence-authoring-workspace.md) (the project
workspace, where `Analyze project` lives) and [ADR-0020](0020-analyze-uploaded-files-into-grounded-framework-tags-with-a-clarification-fsm.md)
(the Analyze / tagging pipeline, now step 0 of the flow). The build is carded on the CEA Kanban
Board alongside the ADR-0035 flow cards. Revisit if a future agent genuinely needs its own
destination, or if the `⋯` override proves undiscoverable in testing and single-step access
needs a more visible home.
