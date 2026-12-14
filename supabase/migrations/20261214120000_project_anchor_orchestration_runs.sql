-- Project-anchor orchestration_runs (flow arc, ADR-0035, card 58).
--
-- Today a run is anchored to exactly one uploaded file (file_id NOT NULL). ADR-0035 makes the
-- PROJECT the unit of the guided flow: a project run walks several files and has no single file, so
-- it needs a nullable file_id and a per-file coverage ledger. This migration is additive and
-- backward-compatible — a single-file run is unchanged (file_id set, project_id null, coverage '{}').
--
-- Still NO distributed-systems machinery: the ledger is one jsonb column on the existing row, not a
-- bus/saga/outbox (CLAUDE.md §2.1, R2 rows stay DORMANT). The pure OUTER cursor that reads/writes the
-- ledger is built separately (card 59); this change only makes room for it. Own-rows RLS throughout.

-- file_id becomes nullable: a project run is anchored by project_id, not a file.
alter table public.orchestration_runs
  alter column file_id drop not null;

-- The per-file coverage ledger for a project run: { [fileId]: 'pending' | 'done' | 'skipped' |
-- 'failed' }. Shape is validated by the pure outer cursor + its unit tests (card 59), not the DB —
-- mirroring how the inner per-step `steps` ledger is validated in code, not by a jsonb constraint.
-- Existing rows get '{}' from the default (single-file runs carry no coverage), so no data is lost.
alter table public.orchestration_runs
  add column if not exists coverage jsonb not null default '{}'::jsonb;

-- Project-anchored lookups (card 60 queries a project's run) get their own index, mirroring the
-- existing user_id / file_id indexes.
create index if not exists orchestration_runs_project_id_idx
  on public.orchestration_runs (project_id);

-- Tighten the write policies for the new shape. A run may now be anchored by a file, a project, or
-- (mid-flow) both, so each anchor is checked only when present: file_id/project_id null is allowed,
-- but a non-null one MUST belong to the signed-in user. This closes the gap where the prior update
-- policy let a user repoint their run at another user's project, and extends the insert guard to the
-- project anchor (AC3). Own-rows select/delete are unchanged.
drop policy if exists "Users insert own orchestration_runs" on public.orchestration_runs;
create policy "Users insert own orchestration_runs" on public.orchestration_runs for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      file_id is null
      or exists (
        select 1 from public.files f
        where f.id = file_id and f.user_id = (select auth.uid())
      )
    )
    and (
      project_id is null
      or exists (
        select 1 from public.projects p
        where p.id = project_id and p.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "Users update own orchestration_runs" on public.orchestration_runs;
create policy "Users update own orchestration_runs" on public.orchestration_runs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      file_id is null
      or exists (
        select 1 from public.files f
        where f.id = file_id and f.user_id = (select auth.uid())
      )
    )
    and (
      project_id is null
      or exists (
        select 1 from public.projects p
        where p.id = project_id and p.user_id = (select auth.uid())
      )
    )
  );

comment on table public.orchestration_runs is
  'Thin orchestration layer workflow position (ADR-0026, project-anchored per ADR-0035): one row per orchestrated flow. A single-file run sets file_id (project_id null); a project run sets project_id with file_id null and tracks per-file progress in the coverage jsonb ledger. Stores ONLY position (status + per-step steps ledger + cursor + per-file coverage) — never agent data — so a failed step leaves prior saves intact and the user resumes. No bus/saga/outbox (R2 DORMANT). Own-rows RLS; a non-null file/project anchor must belong to the user.';
