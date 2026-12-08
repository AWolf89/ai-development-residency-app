---
status: accepted
date: 2026-12-07
decision-makers: Amanda Wolf
---

# 0034. Make the project page an evidence-authoring workspace

## Context and Problem Statement

The project detail page (`/dashboard/projects/[id]`) is today a **read-only hub**: it
renders nine sections (Overview, Evidence, Decisions, Claims, Learning, Outcomes, Open
questions, etc.) derived on read, with only `Edit` and `Delete project` in its header
(`ProjectActions.tsx`). To add a source, a claim, or a learning moment to a project, the
user must leave the project, go to the relevant global Evidence Library page
(`/dashboard/files`, `/dashboard/claims`, `/dashboard/learning-moments`), create the item,
and assign it back — a recall-heavy, context-switching flow. Usability testing of the live
app (owner walkthrough, 2026-12-07) found the page "not intuitive" because "all the options
should be within the project."

The question: **should the project page stay a read-only hub, or become the place where a
project's evidence is authored — and if so, how do we add create actions without
re-implementing each feature's create and validation logic or weakening the HITL rules
(R1, ACTIVE) that guard every side effect?**

## Decision Drivers

* The project is the user's mental unit of work; authoring should happen where the data is
  shown, not on a separate global page (fewer context switches — the core usability
  complaint).
* Do not duplicate or re-implement create/validation/HITL logic — each feature already owns
  its create flow (R3 §3 SOLID / DRY, in force; R1 HITL gates, ACTIVE per ADR-0013).
* Keep destructive actions from sharing header space with routine ones (R1 HITL isolation
  principle — a destructive action should not sit one click from everyday actions).
* No new tables or migrations unless a feature genuinely needs one (CLAUDE.md
  anti-cargo-cult clause); compose existing entry points, following ADR-0026.
* Keep the button hierarchy consistent with the existing MUI tiers (`contained` /
  `outlined` / `text`); introduce no new button style.

## Considered Options

* In-section authoring workspace that composes each feature's existing create flow in place
* Keep the read-only hub; authoring stays on the separate per-feature pages and forms
* One monolithic "Edit project" mega-form that owns create logic for every section

## Decision Outcome

Chosen option: "In-section authoring workspace that composes each feature's existing create flow in place", because it puts authoring where the user expects it while reusing — not re-implementing — every feature's create and HITL-gated save path.

Concretely:

1. **Each section hosts its own create action** rendered as the existing tertiary button
   tier (MUI `variant="text"`, terracotta label): Evidence → `+ Add files`, Decisions →
   `+ Add decision`, Claims → `+ Add claim`, Learning → `+ Add learning moment`. Each action
   opens that feature's **already-built** create flow (dialog or route) pre-scoped to this
   project; it does **not** write to the database directly and does **not** introduce new
   create logic. The page composes existing entry points (same philosophy as ADR-0026).
2. **A project-level `Analyze project` action** (primary `contained` button) runs the
   existing File Analysis pipeline (ADR-0020) across the project's files. It must skip files
   already analysed so it never double-analyses, and it stays HITL-gated like every analysis.
3. **`Delete project` moves out of the detail header into Edit mode** (`/projects/[id]/edit`),
   with its confirm dialog, so a destructive action no longer sits beside routine ones.
4. **File-adding lives only in the Evidence section** (the redundant header "Add evidence"
   is removed). `+ Add files` (plural) accepts **multiple files at once** via drag-and-drop
   or browse; each file is assigned to the project and fanned into the File Analysis pipeline.
5. The global Evidence Library tabs (Projects / Claims / Learning moments / Sources) stay
   **as built** — the cross-project view is retained, not demoted or removed in this change.

### Consequences

* Good, because a project is built and fine-tuned in one place, matching the user's mental
  model and removing the leave-and-reassign round trip.
* Good, because every create action reuses its feature's existing HITL-gated flow, so no
  new reasoning, validation, or save logic is added and the HITL isolation rule holds.
* Good, because the destructive delete is relocated behind Edit, reducing accidental loss.
* Bad, because the detail page is no longer strictly read-only: it now hosts triggers for
  mutations (via composed flows), so it carries more client state and more to test than a
  pure read surface.
* Bad, because multi-file upload is genuinely new functional surface (a batch that fans into
  File Analysis) and must be coordinated with `Analyze project` to avoid analysing a file
  twice.
* Bad, because adding a control to every section risks clutter; mitigated by using the quiet
  `text` tier and a single Evidence dropzone rather than many prominent buttons.

### Confirmation

Enforced by review plus the test plan for this feature: each section's `+ Add` action is
asserted to invoke the corresponding **existing** feature action (not a new DB write) and to
be project-scoped; `Analyze project` is asserted to skip already-analysed files; the
project detail page component no longer renders a delete control, and `/projects/[id]/edit`
does; the multi-file upload is asserted to accept several files and create one File Analysis
job per file assigned to the project. Pure selectors stay pure (R3 §3); Supabase access
stays behind the existing thin repositories.

## Pros and Cons of the Options

### In-section authoring workspace that composes each feature's existing create flow in place

* Good, because authoring happens where the evidence lives, with no context switch.
* Good, because it reuses each feature's create + HITL flow instead of re-implementing it.
* Good, because it needs no new tables and only composes existing routes/dialogs.
* Bad, because the page gains mutation triggers and client state, so it is no longer a pure
  read surface and needs more tests.

### Keep the read-only hub; authoring stays on the separate per-feature pages and forms

* Good, because the detail page stays a simple, fully read-only projection (easiest to test).
* Good, because it needs no new work at all.
* Bad, because it leaves the exact friction the walkthrough flagged: every addition is a
  leave-the-project, create, come-back-and-assign round trip.

### One monolithic "Edit project" mega-form that owns create logic for every section

* Good, because all authoring is behind one explicit "edit" surface.
* Bad, because it re-implements create and validation logic already owned by each feature,
  duplicating HITL gates and violating SRP/DRY (R3 §3) — the anti-pattern this stack avoids.
* Bad, because a single giant form is harder to use and to keep accessible than in-context
  actions.

## More Information

Driven by the owner usability walkthrough on 2026-12-07 and the Figma concept on the
"Project page — redesign (concept)" page of the Career-Profile dashboard file. Extends the
read-only Project Workspace hub (CEA Kanban card 7) into an authoring surface, and composes
existing entry points per [ADR-0026](0026-compose-the-agents-with-a-thin-supervisor-fsm-over-existing-entry-points.md).
Builds on [ADR-0019](0019-add-projects-as-a-cross-cutting-organising-entity-and-file-detail-hub.md)
(projects as the organising entity) and [ADR-0020](0020-analyze-uploaded-files-into-grounded-framework-tags-with-a-clarification-fsm.md)
(the File Analysis pipeline that `Analyze project` and multi-file upload feed). Consciously
diverges, for projects, from the strictly-read-only overview pattern chosen for target roles
in [ADR-0028](0028-resolve-a-target-role-to-its-framework-job-function-for-the-overview.md).
Realises the backlog `project:` cards 34 (add/link files to project) and 37 (project-level
analyze-all). Revisit if a composed create flow needs a project-specific variant, or if the
cross-project Evidence Library tabs should later be demoted once in-project authoring is the
primary path.
