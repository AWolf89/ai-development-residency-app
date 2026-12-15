-- Sync the orchestration_runs cursor/failure_step check constraints with STEP_ORDER (bugfix).
--
-- Card 57 (ADR-0020/0036) made `analyze` step 0 of the flow, so STEP_ORDER is now
-- analyze → reconcile → propose → interview → review (src/lib/orchestrator/types.ts). The original
-- table (20261123140000) predates that step and still constrains `cursor` and `failure_step` to the
-- four later steps only. A fresh run starts at `cursor = 'analyze'`, so EVERY run — single-file and
-- project alike — fails its insert with `orchestration_runs_cursor_check`. The code change shipped
-- without a matching migration; the pure-router/RTL tests mock the DB boundary, so none exercised the
-- real CHECK and the drift went unnoticed until an end-to-end run.
--
-- This is a pure constraint-sync: widen both checks to include 'analyze'. No new column, no data
-- change (no row can already hold 'analyze', since the old constraint forbade it), no new decision —
-- it brings the DB in line with the step set card 57 already decided. Still NO distributed-systems
-- machinery (R2 rows stay DORMANT). Own-rows RLS is untouched.

alter table public.orchestration_runs
  drop constraint if exists orchestration_runs_cursor_check;
alter table public.orchestration_runs
  add constraint orchestration_runs_cursor_check
  check (cursor in ('analyze', 'reconcile', 'propose', 'interview', 'review'));

alter table public.orchestration_runs
  drop constraint if exists orchestration_runs_failure_step_check;
alter table public.orchestration_runs
  add constraint orchestration_runs_failure_step_check
  check (failure_step in ('analyze', 'reconcile', 'propose', 'interview', 'review'));
