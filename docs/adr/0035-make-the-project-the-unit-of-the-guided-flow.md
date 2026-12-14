---
status: accepted
date: 2026-12-13
decision-makers: Amanda Wolf
---

# 0035. Make the project the unit of the guided flow

## Context and Problem Statement

The guided flow (ADR-0026) anchors one run to one **file**: `orchestration_runs.file_id` is
`NOT NULL` and every step runner reads `run.file_id` (`reconcileFile(file_id)`,
`proposeFromFile(file_id)`, the interview titled by that file, `startReview` over that file's
first linked record). The entry screen (`FlowStart.tsx`) lists **every** uploaded file,
unfiltered — a file that has already been walked through the flow is never removed, and one
real project that was uploaded as many documents shows up as many separate rows (the owner's
own library shows nine `CCP Peer Pods …` files and a duplicated `Career Evidence Agent.pdf`).
The user grinds near-identical files one at a time, and because each run sees only one file,
the agents cannot connect a decision in one document to the outcome in another — even though
the reviewer and the Investigation Queue already reach across files incidentally (a review of
`Problems & Goals.pdf` flags evidence from `Community Collaboration Program Narrative v2.pdf`,
and the completed flow's queue already lists "resume interview" items from other files).

The question: **should the guided flow stay anchored to a single file, or become anchored to
a project — so a user walks a whole project's evidence through the flow and the agents see its
files together — and if so, how do we do that without re-implementing the agents, breaking the
HITL gates (R1, ACTIVE), or adding distributed-systems machinery (anti-cargo-cult clause)?**

## Decision Drivers

* AC1: reuse the existing per-agent entry points and the thin orchestrator FSM (ADR-0026) —
  no new agent reasoning, no bus/saga/outbox (CLAUDE.md §2.1).
* AC2: every evidence side effect must still pass its own agent's accept-only HITL gate
  (R1, ACTIVE per ADR-0013).
* AC3: the entry point must stop growing without bound — files already walked, and the
  duplicate facets of one project, must not clutter it.
* AC4: cross-file synthesis — the flow must let a project's files be seen **together**, so
  gaps, decisions, and outcomes connect across documents instead of per-file silos.
* AC5: durable, resumable position (ADR-0014/0026): a file that fails leaves prior files'
  saves intact and the run resumes where it stopped.
* AC6: a file with **no** project still has a path through the flow (unassigned one-offs).
* AC7: bounded cost — fan-out must respect the R3 execution caps (`max_tokens`, bounded
  steps); no unbounded loop and no single call stuffed with every file (truncation risk,
  the GF1 / `PROPOSAL_MAX_OUTPUT_TOKENS` lesson).
* AC8: operates only on the user's own data (RLS), like every run today.

## Considered Options

* Project-anchored run that fans out over the project's files, with a project-level map pass
* Keep the file-anchored run and only filter and group the entry list by project
* One cross-file reasoning pass that sees all a project's files at once in a single
  propose/interview

## Decision Outcome

Chosen option: "Project-anchored run that fans out over the project's files, with a project-level map pass", because it is the smallest change that fixes the entry-list problem **and** unlocks cross-file synthesis while reusing every agent and the existing FSM.

Concretely:

1. **The project becomes the run's anchor.** `orchestration_runs` gains the project as its
   scope: `file_id` becomes nullable and a per-file **coverage ledger** records which of the
   project's files are `pending` / `done` / `skipped` / `failed`. The existing position FSM
   (`src/lib/orchestrator/machine.ts`) is reused unchanged for the four within-file steps; a
   small **pure** outer cursor advances from one file to the next. Nothing new reasons — the
   outer cursor is the same discriminated-union + pure `reduce(state, event)` pattern, so the
   R2 saga/outbox rows stay **DORMANT** (a bounded loop in one FSM over one row, no async
   workers).
2. **Each file is still walked by the existing per-file runners** (reconcile → propose →
   interview → review), so the per-file leg adds **no** new agent reasoning and keeps each
   HITL gate small — the user still approves one file's proposal at a time.
3. **A terminal project-level "map" pass** surfaces the project's Gap Check and Investigation
   Queue — both already derive-on-read and already cross-file — as the whole-project synthesis
   the user came for. A *model-driven* single pass over all files at once is **out of scope
   here** (see the rejected third option) and deferred to its own ADR.
4. **The entry screen lists projects, not a flat file list** — plus an "Unassigned files"
   bucket (AC6) — and **hides files already covered** by a completed run (AC3). The per-file
   run stays available for an unassigned one-off.

This **builds on and revises the file-anchor of [ADR-0026](0026-compose-the-agents-with-a-thin-supervisor-fsm-over-existing-entry-points.md)**;
it does **not** supersede it. ADR-0026's core decision — a thin supervisor FSM that composes
existing entry points with a review gate at each step, position in one durable row, no
bus/saga/LangGraph — stands in full. Only the run's unit of work changes, from one file to one
project.

### Consequences

* Good, because it fixes the actual defect: the unbounded, duplicate-ridden entry list
  collapses to a short list of projects — the nine `CCP Peer Pods` facets become one run.
* Good, because cross-file synthesis becomes principled instead of incidental: the terminal
  map pass sees the whole project, so decisions, outcomes, and gaps connect across documents —
  the Career Evidence Agent's core thesis — and the already-observed cross-file reach of the
  reviewer/queue is now scoped to a project rather than leaking arbitrarily.
* Good, because the per-file leg reuses the existing runners and FSM, so AC1/AC2 hold exactly
  as ADR-0026 proved them: the orchestrator's injected deps still expose no save, and each
  agent's own accept-only action stays the only write path.
* Good, because fan-out keeps every HITL gate small (one file at a time), avoiding the
  rubber-stamp risk a single project-wide mega-proposal would create.
* Bad, because `orchestration_runs` changes shape — a nullable `file_id`, a project anchor,
  and a per-file coverage ledger — so this needs a migration and this ADR, for a table
  ADR-0026 itself called "optional, last."
* Bad, because fan-out multiplies model calls (files × steps), so the R3 cost/latency caps and
  the multiplicative-error-decay warning bite harder; mitigated by the bounded per-file step
  order and by skipping already-covered files, but a large project is a real cost.
* Bad, because "which files are covered" is per-item bookkeeping moved up a level: adding a
  file to a project mid-run must mark just that file uncovered without disturbing `done` files.

### Confirmation

Enforced by the existing test disciplines plus new cases: the inner position router stays
unit-tested to 100% (`machine.test.ts`), and the outer per-file cursor is added as a **pure**
reducer tested with canned inputs (advance to next uncovered file; a failed file keeps prior
files `done`; a file added mid-run is `pending` without touching others). The boundary test
still asserts the orchestrator deps expose **no** save and that each agent's own accept-only
action is the only write path (AC1/AC2). A test asserts the entry screen excludes files
already covered by a completed run and groups the rest by project (AC3), and that an
unassigned file still starts a run (AC6). Own-rows RLS on `orchestration_runs` is retained,
now keyed on the project's ownership as well as the file's (AC8). The deterministic eval gate
(`npm test` + the per-agent mock suites + `eval:agents:selftest`) is re-run unchanged to
confirm no agent reasoning moved.

## Pros and Cons of the Options

### Project-anchored run that fans out over the project's files, with a project-level map pass

* Good, because it fixes the entry-list problem and delivers cross-file synthesis in one
  change, while reusing every agent and the existing FSM.
* Good, because the per-file leg is unchanged, so no new reasoning and small, reviewable HITL
  gates; the only new surface is a bounded outer cursor and the terminal derive-on-read map.
* Good, because it matches the direction already set by the project authoring workspace
  (ADR-0034) and the timeline-anchored interview (ADR-0021): the project is the user's unit.
* Bad, because it needs a schema change and migration on `orchestration_runs` and introduces
  per-file coverage bookkeeping at the project level.
* Bad, because fan-out's model-call count grows with the project's file count (cost/latency).

### Keep the file-anchored run and only filter and group the entry list by project

* Good, because it is the cheapest possible change — a query and presentation tweak in
  `FlowStart.tsx` / `page.tsx`, no schema change, no ADR beyond a note.
* Good, because it immediately removes the wall-of-files and duplicate clutter (AC3).
* Bad, because it does **nothing** for AC4: every run still sees one file, so decisions and
  outcomes stay siloed per document — the main reason for the change goes unmet.
* Bad, because grouping a flat list still leaves the user starting a separate run per file.

### One cross-file reasoning pass over all a project's files at once

* Good, because it is the richest form of synthesis — one propose/interview reasons over the
  whole project and can connect everything directly.
* Bad, because it is the case most likely to overflow the model context and truncate output
  (the GF1 / `PROPOSAL_MAX_OUTPUT_TOKENS` lesson), and it compounds error across a long
  ungrounded pass (R3 multiplicative decay).
* Bad, because one project-wide proposal makes a single HITL gate span many files, which is
  hard to review honestly and invites rubber-stamping (R1 HITL intent).
* Bad, because it is genuinely new multi-file reasoning that must be freshly grounded and
  schema-validated — the largest and riskiest build; better deferred to its own ADR once the
  fan-out version proves the scope.

## More Information

Builds on and revises the file-anchor of
[ADR-0026](0026-compose-the-agents-with-a-thin-supervisor-fsm-over-existing-entry-points.md)
(thin supervisor FSM — retained) and composes the same per-agent entry points it does:
[ADR-0023](0023-reconcile-new-uploads-against-existing-evidence-and-store-co.md) (reconcile),
the Auto-propose flow, [ADR-0021](0021-anchor-the-cdm-interview-to-a-user-corrected-project-timeline.md)
/ [ADR-0013](0013-model-the-reasoning-interview-as-an-explicit-fsm.md) (interview FSM + HITL),
[ADR-0016](0016-model-the-reviewer-agent-check-as-a-grounded-fsm-quality-gate.md) (reviewer),
and [ADR-0024](0024-present-gap-verdicts-in-four-categories-and-route-unverified.md) (gap /
Investigation Queue, the terminal map). Continues the project-as-unit direction of
[ADR-0019](0019-add-projects-as-a-cross-cutting-organising-entity-and-file-detail-hub.md)
(projects as the organising entity) and
[ADR-0034](0034-make-the-project-page-an-evidence-authoring-workspace.md) (project authoring
workspace). The staged roadmap — (1) filter/group the entry list now, (2) the project-anchored
fan-out of this ADR, (3) a future model-driven single pass — lives in
`docs/design/project-scoped-guided-flow.md`. Revisit when the fan-out's cost is measured on a
real project, or when a true single-pass cross-file reasoning step is wanted (its own ADR),
or if the app ever splits into services / async workers (which would move the R2 saga/outbox
rows from DORMANT to ACTIVE under their own ADR).
