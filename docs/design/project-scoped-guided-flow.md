# Design: Project-scoped guided flow + evidence-building IA

> Status: proposed 2026-12-13
> Date: 2026-12-13
> Related: [ADR-0035](../adr/0035-make-the-project-the-unit-of-the-guided-flow.md),
> [ADR-0036](../adr/0036-make-evidence-building-an-action-on-a-file-or-project-not-a.md),
> [ADR-0026](../adr/0026-compose-the-agents-with-a-thin-supervisor-fsm-over-existing-entry-points.md),
> [ADR-0019](../adr/0019-add-projects-as-a-cross-cutting-organising-entity-and-file-detail-hub.md),
> [ADR-0020](../adr/0020-analyze-uploaded-files-into-grounded-framework-tags-with-a-clarification-fsm.md),
> [ADR-0021](../adr/0021-anchor-the-cdm-interview-to-a-user-corrected-project-timeline.md),
> [ADR-0024](../adr/0024-present-gap-verdicts-in-four-categories-and-route-unverified.md),
> [ADR-0034](../adr/0034-make-the-project-page-an-evidence-authoring-workspace.md)

## 1. Problem

Two halves of the same root cause.

**(a) The flow is anchored to one file.** `orchestration_runs.file_id` is `NOT NULL`;
`startRun` takes a `fileId`; every step runner reads `run.file_id`. The entry screen lists
**every** file, unfiltered — files already walked are never removed, and one real project
uploaded as many documents shows as many rows (the owner's library shows nine `CCP Peer Pods`
files and a duplicated `Career Evidence Agent.pdf`). Each run sees one file, so a decision in
one document can't be connected to the outcome in another, even though the reviewer and the
Investigation Queue already reach across files incidentally.

**(b) The same agents are invoked from three overlapping surfaces.** A **Guided Flow** nav
destination; **loose per-file buttons** on Sources (`Analyze`, `Propose records`,
`Check for conflicts`); and a library-wide **`Analyze all`**. The flow was added *alongside*
the manual buttons, never instead of them, and the sidebar mixes a verb ("Guided Flow") with
nouns. With no rule for *where an action lives*, each new agent adds another surface and the IA
churns.

We want the **project** to be the unit the user walks through the flow, **one canonical way to
invoke each agent**, and a nav that stops drifting — without re-implementing the agents or
weakening the HITL gates.

## 2. Goals and non-goals

**Goals**
- Anchor a guided-flow run to a **project**; fan out over its files through the existing steps.
- **One verb, two scopes:** *Build evidence (project)* (recommended) and *Build evidence (file)*.
- **Remove "Guided Flow" from the nav** — it becomes an action on a file / project (nouns in
  the nav, verbs on the noun).
- **Demote** the three loose per-file buttons into a `⋯` "run one step" override.
- **No library-wide batch:** remove `Analyze all` on Sources; batch lives at project scope only.
- Add **Analyze (tagging) as step 0** of the flow, so the terminal map is never empty.
- A terminal **project map** (Gap Check + Investigation Queue) that reads across the project.
- Durable, **resumable** position: a failed file leaves prior files' saves intact.
- Reuse the per-file runners + the position FSM unchanged; add no new agent reasoning.

**Non-goals**
- **No** model-driven single pass over all a project's files at once — that is **Tier 3**, and
  it is already represented by Kanban card 37 (project-level analyze-all), which carries its own
  ADR requirement. Not re-carded here. See §11.
- No bus / saga / outbox / LangGraph — the outer loop is a bounded pure FSM over one row.
- No change to each agent's own reasoning or its accept-only HITL gate.
- The Evidence Library **tabs** (Projects / Sources / Claims / Learning) stay; only the per-file
  **actions** inside Sources change.

## 3. Design overview

The run is re-anchored from a file to a project. The existing inner FSM
(`src/lib/orchestrator/machine.ts`) still drives the within-file steps **unchanged**; a new
**pure outer cursor** advances from one of the project's files to the next, recording each
file's status in a per-file **coverage ledger** on the run row. `STEP_ORDER` gains **analyze**
as step 0 (`analyze → reconcile → propose → interview → review`), so the tags the Gap Check
needs are produced inside the flow. When every file is covered, the run reaches `complete` and
surfaces the project's Gap Check / Investigation Queue — both already derive-on-read and
cross-file — as the whole-project map. Evidence-building is launched as an **action** on a file
or a project, not from a nav page.

```mermaid
flowchart TD
    U[User] --> N{Where}
    N -->|Project page: Build evidence| PR[Project run: project_id anchor]
    N -->|File row/detail: Build evidence| FR[Single-file run: file anchor]
    N -->|File row: ⋯ run one step| OV[Advanced override: analyze/reconcile/propose/review alone]
    PR --> OC{Outer cursor: next uncovered file}
    OC -->|file| INNER[Inner FSM: analyze → reconcile → propose → interview → review]
    INNER -->|each side effect| HITL[Agent's own accept-only HITL gate — unchanged]
    INNER -->|file done/skipped/failed| LEDGER[(orchestration_runs: per-file coverage ledger)]
    LEDGER --> OC
    OC -->|none left| MAP[Project map: Gap Check + Investigation Queue, ADR-0024]
    FR --> INNER
    MAP --> DONE[Run complete]
```

**State shape (outer + inner).** Position only — no agent data is duplicated (ADR-0026).

```
ProjectRun {
  project_id            // the anchor (set for a project run)
  file_id: nullable     // the file currently in focus, or null between files / for the map
  coverage: {           // the per-file ledger — the new bookkeeping
    [fileId]: "pending" | "done" | "skipped" | "failed"
  }
  inner: OrchestrationState   // the existing step FSM for the focused file (now 5 steps)
  status: "running" | "awaiting_review" | "failed" | "complete"
}
```

## 4. Information architecture (one verb, two scopes, one override)

The whole action surface, after this change:

| Scope | Action(s) | Notes |
|---|---|---|
| **Project** | **Build evidence** (full flow) · **Analyze project** (tag-only) | Recommended path; `Analyze project` is the project-scope single-step |
| **File** | **Build evidence** (single-file flow) · `⋯` run one step | `⋯` = analyze / reconcile / propose / review individually (advanced) |
| ~~Everything~~ | ~~Analyze all~~ | **Removed** — to batch, assign files to a project |

- **Nav holds nouns only:** Career Profile · Evidence Library. "Guided Flow" leaves the sidebar;
  the `/dashboard/flow` wizard route stays as the surface the action opens.
- **The three loose per-file buttons are demoted**, not deleted — kept under `⋯` for debugging.
- **Unassigned files** get the single-file flow (or `⋯`); there is no bulk path for them, which
  nudges grouping into a project (where batch and synthesis belong).

## 5. Tech choices

- **Reuse the inner FSM; add a pure outer cursor (not a new engine).** *Why:* the position
  router already tracks steps file-agnostically, so the project loop is one more pure
  `reduce(state, event)` layer. *Alternative:* a workflow runtime (bus/saga/LangGraph) —
  rejected (anti-cargo-cult). *Analogy:* a playlist playing each track with the existing player.
- **Project becomes the anchor; `file_id` nullable + coverage ledger.** *Why:* the run outlives
  any one file and must know which remain. *Alternative:* a `run_files` join table — heavier;
  the ledger is a small JSON column like the existing `steps` ledger.
- **Analyze as step 0.** *Why:* the Gap Check map is fed by File Analysis tags (ADR-0020); if
  Analyze sits outside the flow, the map can be mysteriously empty. *Alternative:* trigger
  Analyze implicitly behind the scenes — rejected (hidden work; a visible step is honest).
- **Flow is an action, not a nav item (ADR-0036).** *Why:* nouns in the nav, verbs on the noun;
  one canonical invocation per agent stops the IA churn. *Alternative:* keep the nav item + loose
  buttons — rejected (the status quo that caused the churn).
- **No library-wide batch.** *Why:* a library-wide pass pays full cost (R3 caps) for no
  synthesis (unrelated files don't cohere). *Alternative:* keep `Analyze all` — rejected.
- **Terminal map = existing derive-on-read Gap Check / Investigation Queue, scoped to project.**
  *Why:* no new model call for the first cut. *Alternative:* a new project-synthesis agent —
  that is Tier 3 / card 37, deferred.

## 6. Data and schema changes

One migration on `orchestration_runs`:
- `file_id` → **nullable** (the focused file lives in the coverage cursor).
- add `coverage jsonb` (default `{}`) — the per-file ledger `{ [fileId]: status }`.
- `project_id` already exists (ADR-0026); it becomes the anchor, set at `startRun`.
- RLS: keep own-rows; the insert check now also requires the **project** to be the user's.

`STEP_ORDER` gains `analyze` as the first step (a code change, not a schema change). Files,
decisions, claims, and learning moments are unchanged (they already carry `project_id`,
ADR-0019). A single-file (unassigned) run keeps today's shape: `project_id` null, `file_id`
set, empty coverage.

## 7. Risks and trade-offs

- **Fan-out cost (files × steps).** *Mitigation:* bounded per-file step order; skip covered
  files; the terminal map adds no model call. Measure on a real project before Tier 3.
- **Schema + ADR churn on a table called "optional, last."** *Mitigation:* small change
  (nullable column + one jsonb ledger), reuses the existing ledger pattern; recorded in ADR-0035.
- **Mid-run file additions.** *Mitigation:* the outer cursor is pure; a `file_added` event
  inserts one `pending` entry and nothing else.
- **Demoted single-step actions are less discoverable.** *Mitigation:* the `⋯` override is for
  power use; the primary path is the flow. Re-visit if testing shows it's undiscoverable.
- **Cross-cutting UI change** (sidebar + Sources + project page). *Mitigation:* staged cards
  (§10); the IA card (nav removal) ships independently of the engine cards.

## 8. Testing approach

- Unit (pure, 100%): the **outer cursor** reducer — advance to next uncovered file; mark
  done/skipped/failed; a failed file leaves prior files `done`; `file_added` inserts one
  `pending`; `complete` only when none uncovered remain.
- Unit: the inner FSM (`machine.test.ts`) unchanged, plus `STEP_ORDER` begins with `analyze`.
- Boundary (`--conditions=react-server`): deps expose **no** save; only the focused file's step
  runner is called; each agent's accept-only action is the sole write path; another user's
  run / project is refused.
- Component (RTL + jsdom): sidebar renders **no** "Guided Flow"; a file row renders
  **Build evidence** and no loose Analyze/Propose/Check buttons; Sources renders no `Analyze
  all`; the project page renders Build evidence + Analyze project.
- Re-run the deterministic eval gate unchanged; 80% coverage floor; selectors pure.

## 9. Kanban cards

Built on the CEA Kanban Board at build order **54–62** (after the current max of 53; no reuse).

| # | Card | ADR |
|---|---|---|
| 54 | ADR + design: project-scoped flow & evidence-building IA | 0035, 0036 |
| 55 | Nav: remove "Guided Flow" from the sidebar (flow becomes an action) | 0036 |
| 56 | File "Build evidence" action + `⋯` run-one-step; remove loose buttons & global Analyze all | 0036 |
| 57 | Add Analyze as step 0 of the guided-flow orchestrator | 0036, 0020 |
| 58 | Schema: project-anchored `orchestration_runs` (nullable `file_id`, coverage ledger, RLS) | 0035 |
| 59 | Outer per-file cursor: pure reducer + unit tests | 0035 |
| 60 | Project-scoped fan-out boundary + `startRun({ projectId })` | 0035 |
| 61 | Project "Build evidence" action + wizard (per-file progress, resume) | 0035 |
| 62 | Project map on completion (project-scoped Gap Check + Investigation Queue) | 0035 |

## 10. Build order & dependencies

55 and 56 (the IA/nav change) are independent and can ship first — they fix the wall-of-files
and the surface confusion without the engine work. 57 (analyze step 0) is a small orchestrator
change. 58 → 59 → 60 → 61 → 62 are the project-scoped engine, in order (schema, then the pure
cursor, then the boundary, then the UI, then the map). 54 is the paperwork (this doc + both
ADRs).

## 11. Staged roadmap (summary)

| Tier | What | Status |
|------|------|--------|
| 1 | Filter/group the entry list | **Subsumed** by the IA change (flow launched from file/project; covered files hidden) — cards 55/56 |
| 2 | Project-anchored fan-out + terminal map + IA | **This design** — ADR-0035 / ADR-0036, cards 54–62 |
| 3 | Model-driven single cross-file pass | **Already Kanban card 37** (project-level analyze-all), which carries its own ADR requirement — not re-carded |
