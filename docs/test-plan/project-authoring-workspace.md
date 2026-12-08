# Test plan: Project-page authoring workspace (cards 38 / 39 / 40)

Status: Draft
Size: Medium
Design: docs/design/project-workspace-authoring-redesign.md (ADR-0034)

Covers the three ADR-0034 cards that turn the read-only project detail page into an
authoring surface:

- **Card 38** — in-section `+ Add` actions (decision / claim / learning moment), each a
  quiet text-tier control that opens that feature's **existing** create form in a **dialog
  in place**, pre-scoped to the project.
- **Card 39** — multi-file drag-and-drop upload in the Evidence section, a batch UI
  affordance over the existing per-file upload → record → assign → analyse chain.
- **Card 40** — move the destructive **Delete project** control (and its confirm dialog)
  off the detail header and onto `/dashboard/projects/[id]/edit`.

Settled with the owner before writing: card 38 opens a **dialog in place** (not a route
navigation); card 39 uses a **pure `planBatchUpload()` + thin dropzone** (Humble Object);
RLS/ownership is **covered at the seam** (the path routes through a server action that
resolves the user server-side) and its true enforcement is verified live, not in Vitest.

## Project choices
- Framework: **Vitest** (`@vitest/coverage-v8`) — the project's runner. Pure logic is a
  node-environment `src/**/*.test.ts`; component tests opt into jsdom with a
  `// @vitest-environment jsdom` docblock and use **@testing-library/react**, exactly as
  `NewProjectButton.test.tsx` and `AuthForm.test.tsx` already do. No new tooling.
- External services: **Supabase is not touched by any test.** The pure batch logic
  (`planBatchUpload`, `summarizeBatchResults`) has no network. Component tests `vi.mock`
  the relevant Server Actions (`recordUploadAction`/upload helper, the create actions, and
  `deleteProjectAction`) and `next/navigation`, so the server/Supabase import chain never
  loads in jsdom — the same isolation `NewProjectButton.test.tsx` uses. **RLS/ownership**
  (a user cannot add to or delete another user's project) and the **detach-not-delete**
  behaviour are **database-layer** guarantees verified against live policies/FKs — asserted
  here only *at the seam* (every mutation goes through a user-resolving Server Action, never
  a raw client write), mirroring `projects-and-file-detail.md`. True enforcement is not
  reachable from Vitest (see [[auth-flow-verification-blocked]]).

## Critical paths
Each must reach 100 percent coverage.
- `planBatchUpload` (new, `src/lib/files/batch.ts`): the **batch gate** (card 39). Partitions
  a dropped `FileList` into accepted vs rejected by reusing the tested `validateFileUpload`,
  preserving order. A bug here silently drops a user's evidence or lets an unsupported file
  through, so every branch is covered with canned file lists.
- HITL cancel writes nothing (cards 38 & 40): cancelling any in-section create dialog, or
  the delete confirm, must call **no** Server Action and write nothing. This is the R1
  HITL-gate guardrail (ACTIVE) at the UI boundary — covered to the branch in the dialog
  component tests.
- Delete routes through `deleteProjectAction` then redirects (card 40): a destructive
  action. Confirm must invoke the user-resolving `deleteProjectAction` (detach-not-hard-
  delete, already tested) and then `push("/dashboard/projects")` — never a raw client
  delete. Covered in the moved delete-section component test.
- Add routes through the existing Server Action, not a raw DB write (card 38): asserted per
  the card's note — the dialog's submit reaches the feature's existing create action; the
  project page never writes a decision/claim/moment row directly.

## Unit tests
- `planBatchUpload` — all files supported: returns them all as `accepted`, in the original
  order, with an empty `rejected` list.
- `planBatchUpload` — mixed: one unsupported type among supported ones → the unsupported
  file is `rejected` with the `validateFileUpload` message, the rest `accepted`, order of
  the accepted preserved.
- `planBatchUpload` — all unsupported: every file `rejected`, `accepted` empty (nothing will
  upload).
- `planBatchUpload` — empty list / no files: returns empty `accepted` and `rejected` (no-op,
  no crash).
- `planBatchUpload` — an over-size file (> `MAX_FILE_BYTES`) and an over-long name are each
  rejected within the batch while siblings are accepted (delegates to `validateFileUpload`
  boundaries, not re-implemented).
- `planBatchUpload` — duplicate file names in one drop are each kept (order preserved); the
  function does not dedupe or reorder (de-dup, if any, is the per-file record step's job).
- `summarizeBatchResults` (new, same module) — folds per-file outcomes into a summary:
  counts succeeded vs failed, collects each failure's message, and reports "N of M
  uploaded" with the all-succeeded, all-failed, and partial cases covered.

## Integration tests
Component-level, with Server Actions and `next/navigation` mocked (no network, Rule 1).

- **Card 38 — in-section add dialogs:** for each of Decisions / Claims / Learning sections,
  the section renders a text-tier `+ Add …` control (not a chip); clicking it opens a
  labelled dialog containing that feature's existing create form; the form is pre-scoped to
  the project (the hidden `project_id` / project field carries this project's id).
- **Card 38 — HITL cancel:** opening an add dialog and clicking Cancel closes it and calls
  the mocked create action **zero times** (critical path).
- **Card 38 — submit wiring:** submitting the embedded form invokes the feature's existing
  create Server Action (the mock is called), proving the page composes the existing entry
  point rather than a new write path.
- **Card 39 — multi-drop:** dropping 3 supported files on the dropzone calls the per-file
  upload helper 3 times (once per file) and assigns each to this project; browsing and
  multi-selecting 3 files does the same (one code path behind both affordances).
- **Card 39 — unsupported among the batch:** dropping 2 supported + 1 unsupported uploads
  the 2 and surfaces a clear rejection message for the 1; the supported uploads are not
  blocked.
- **Card 39 — partial failure:** when the upload helper rejects for one file, the others
  still complete and the failure is surfaced (driven through `summarizeBatchResults`).
- **Card 39 — analyse once:** each uploaded file is queued for File Analysis exactly once on
  upload; the batch does not re-queue (coordination with card 37's project-level analyse is
  asserted at the seam — the per-file analyse entry point is called once per accepted file).
- **Card 40 — header has no delete:** the project detail header (`ProjectActions`) renders
  Edit (and the new Analyze/Add actions) but **no** "Delete project" control.
- **Card 40 — delete lives in Edit:** the edit page renders "Delete project" with its confirm
  dialog; confirming calls `deleteProjectAction` once and then `push("/dashboard/projects")`
  (critical path); cancelling the confirm calls the action **zero times** (critical path).

## End-to-end tests
Not required (medium).

## Edge cases and errors
- Empty drop / no files chosen → no-op, nothing uploads, no error thrown.
- All-unsupported batch → nothing uploads; one clear "that file type isn't supported" message
  per rejected file; the dropzone stays usable.
- Over-size (> 25 MB) or over-long-name file inside a batch → that file rejected at the gate;
  siblings still upload.
- Duplicate file names in one drop → each handled, order preserved.
- One file fails mid-upload → the rest succeed; the failure count and message are surfaced.
- Add dialog cancelled → nothing written (HITL).
- Delete confirm cancelled → nothing deleted (HITL).
- Project not owned by the caller → add and delete rejected by RLS (database layer; asserted
  at the seam here, verified live).
- Deleting a project → its files / records / moments are **detached** (`project_id` → null),
  not deleted (FK `on delete set null`; unchanged, DB-layer behaviour).

## Kanban cards
- **PR-T1 Batch-upload unit tests:** every branch of `planBatchUpload` and
  `summarizeBatchResults` with canned file lists (critical path, 100%) — maps to card 39
  *Multi-file drag-and-drop upload in the Evidence section*.
- **PR-T2 Batch-dropzone component tests:** multi-drop and multi-browse call per-file upload
  once each; unsupported file rejected while others upload; partial failure surfaced;
  analyse-once wiring — maps to card 39.
- **PR-T3 In-section add-dialog component tests:** each section's text-tier `+ Add` opens the
  right embedded create form scoped to the project; Cancel writes nothing (HITL, critical);
  submit reaches the existing create action — maps to card 38 *In-section add actions on the
  project page*.
- **PR-T4 Delete-moved-to-Edit component tests:** detail header has no Delete; edit page shows
  Delete + confirm; Confirm → `deleteProjectAction` then redirect; Cancel writes nothing
  (critical) — maps to card 40 *Move Delete project into Edit mode*.
