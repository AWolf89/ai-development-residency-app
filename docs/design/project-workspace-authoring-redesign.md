# Design: Project page as an evidence-authoring workspace

> Status: approved 2026-12-07
> Date: 2026-12-07
> Related: [ADR-0034](../adr/0034-make-the-project-page-an-evidence-authoring-workspace.md),
> [ADR-0019](../adr/0019-add-projects-as-a-cross-cutting-organising-entity-and-file-detail-hub.md),
> [ADR-0020](../adr/0020-analyze-uploaded-files-into-grounded-framework-tags-with-a-clarification-fsm.md),
> [ADR-0026](../adr/0026-compose-the-agents-with-a-thin-supervisor-fsm-over-existing-entry-points.md)
> Figma: "Project page — redesign (concept)" page, Career-Profile dashboard file

## 1. Problem

The project detail page (`/dashboard/projects/[id]`) is a **read-only hub**. To add a
source, decision, claim, or learning moment to a project, the user has to leave the project,
open the matching global Evidence Library page, create the item, then come back and assign it.
The owner walkthrough (2026-12-07) found this "not intuitive" — the expectation is that
"all the options should be within the project," plus a way to "analyze the whole project
from this page." We want the project page to become the place a project is *built*, without
re-writing the create logic each feature already owns or weakening the HITL safety gates.

## 2. Goals and non-goals

**Goals**
- Author a project's evidence **in place**: each section has its own create action.
- One project-level **Analyze project** action over the project's files.
- **Multiple-file upload** (drag-and-drop or browse) into the project, in the Evidence
  section only.
- Move the destructive **Delete project** out of the detail header into **Edit** mode.
- Reuse each feature's existing create + HITL flow; add no new create/validation logic.

**Non-goals**
- No change to the global Evidence Library tabs (they stay as built — cross-project view).
- No new database tables or migrations.
- No new AI/agent reasoning; `Analyze project` composes the existing File Analysis pipeline.
- No new button component or style (reuse the existing `contained`/`outlined`/`text` tiers).

## 3. Design overview

The page stays a derived-on-read projection, but each section gains a quiet `text`-tier
`+ Add` action that **opens that feature's existing create flow**, pre-scoped to the project.
Every side effect still runs through the feature's own HITL gate. `Analyze project` composes
the File Analysis pipeline over the project's not-yet-analysed files. `Delete project` is
relocated to the edit route.

```mermaid
flowchart TD
    U[User on project page] --> P["/dashboard/projects/[id] (read-only projection)"]
    P -->|+ Add files / drag-drop| UP[Multi-file upload → File Analysis pipeline ADR-0020]
    P -->|+ Add decision| DR[Existing decision-record create flow + HITL]
    P -->|+ Add claim| CL[Existing claim create flow + HITL]
    P -->|+ Add learning moment| LM[Existing learning-moment create flow + HITL]
    P -->|Analyze project| AN[File Analysis over project files, skip already-analysed]
    P -->|Edit| ED["/projects/[id]/edit (hosts Delete project + confirm)"]
    UP --> DB[(Supabase: files, assigned to project)]
    DR --> DB2[(decision_records)]
    CL --> DB3[(claims)]
    LM --> DB4[(learning_moments)]
    AN --> DB5[(reference_items tags, HITL-gated)]
    ED -->|confirm| DEL[deleteProjectAction detaches evidence]
```

## 4. Tech choices

- **Compose existing feature entry points (not new create logic).** Each `+ Add` opens the
  dialog/route the feature already ships. *Why:* reuses one tested create + HITL path per
  feature instead of duplicating it — like calling a function instead of copy-pasting it.
  *Alternative:* a monolithic "edit project" form that re-implements every create — rejected
  (duplicates logic, violates SRP/DRY). *Analogy:* a kitchen where every station keeps its
  own recipe; the project page just seats the order at the right station.
- **MUI `text` button tier for in-section actions.** *Why:* it is the app's existing
  low-emphasis action style, so no new component and no clash with the status chips.
  *Alternative:* a pill/chip-styled button — rejected (reads as a status chip, not an action).
- **`Analyze project` composes the File Analysis pipeline (ADR-0020), skipping analysed
  files.** *Why:* no new agent; one batched pass over the project. *Alternative:* a new
  project-analysis agent — rejected (anti-cargo-cult; the pipeline exists). *Analogy:*
  running the existing spell-checker over a whole folder instead of each file.
- **Multi-file upload fans each file into the existing per-file analysis job.** *Why:* the
  pipeline is already per-file; the batch is a UI affordance over it. *Alternative:* a new
  batch ingestion path — rejected (duplicates the per-file flow).
- **Delete relocated to the `/edit` route.** *Why:* keeps a destructive action off the
  everyday surface. *Alternative:* leave it in the header behind an overflow menu — weaker
  separation.

## 5. Data and schema changes

**None.** Files already carry a nullable `project_id` (ADR-0019); decisions, claims, and
learning moments already link to a project. Create actions use existing tables and server
actions; `Analyze project` writes only the tags the File Analysis pipeline already writes,
HITL-gated. No migration.

## 6. Risks and trade-offs

- **Page is no longer strictly read-only.** It now hosts mutation triggers, so there is more
  client state and more to test. *Mitigation:* the mutations live in the composed flows, not
  in the page; the page still renders from derived reads.
- **Double-analysis.** `Analyze project` + a just-uploaded batch could analyse a file twice.
  *Mitigation:* `Analyze project` skips files already analysed; uploads enqueue analysis once.
- **Clutter.** A control per section can crowd the page. *Mitigation:* quiet `text` tier,
  one Evidence dropzone, no per-row buttons.
- **Scope creep into the feature flows.** Opening create flows "scoped to this project" may
  need a small project-context param. *Mitigation:* pass the project id into the existing
  flow; do not fork the flow.

## 7. Testing approach

- Unit: each `+ Add` action resolves to the correct existing feature action, project-scoped
  (mock the server action; assert it is called, not a raw DB write).
- Unit: `Analyze project` selects only not-yet-analysed files for the project.
- Component (RTL + jsdom, per the app's `.test.tsx` setup): the detail page renders the
  section add actions and renders **no** delete control; `/edit` renders the delete control.
- Component: the Evidence dropzone accepts multiple files and raises one analysis/assign per
  file.
- Follow the 80% coverage floor; keep selectors pure and fully covered.

## 8. Kanban cards

1. **Project page: in-section create actions** — Add `text`-tier `+ Add decision / claim /
   learning moment` to their sections, each opening the feature's existing HITL-gated create
   flow scoped to the project. No new create logic.
2. **Multi-file upload into a project** — Evidence `+ Add files` (plural) accepts several
   files via drag-and-drop or browse; assign each to the project and enqueue the existing
   per-file File Analysis job.
3. **Project-level "Analyze project" action** — one `contained` action runs File Analysis
   across the project's files, skipping already-analysed ones, HITL-gated.
4. **Relocate "Delete project" to Edit mode** — remove the delete control from the detail
   header; place it, with its confirm dialog, on `/projects/[id]/edit`.
5. **ADR + design doc** — record the decision ([ADR-0034](../adr/0034-make-the-project-page-an-evidence-authoring-workspace.md))
   and this design; accept on sign-off. *(This card is the paperwork; it is already drafted.)*
