-- ---------------------------------------------------------------------------
-- Idempotency ledger for at-least-once-delivered mutations (PenTest F-04,
-- CLAUDE.md rule 7 / R2 §2).
--
-- Network delivery and React/Server-Action retries are at-least-once, so a
-- cost-bearing mutation (one that spends on a model call and/or inserts rows)
-- can run more than once for a single user intent. A client-generated request
-- id, inserted here under a PRIMARY KEY, is the dedupe gate: the first insert
-- wins; a duplicate insert hits the unique violation and the caller discards it
-- (src/lib/idempotency/guard.ts `runOnce`).
--
-- `request_id` is a client UUID (globally unique), so it alone is the guard.
-- `user_id` scopes rows for RLS and auditing. The delete policy exists only so a
-- genuinely FAILED request can release its just-claimed id and be retried
-- (release-on-failure); normal processing never deletes.
-- ---------------------------------------------------------------------------

create table if not exists public.processed_requests (
  request_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  operation text not null,
  created_at timestamptz not null default now()
);

alter table public.processed_requests enable row level security;

create policy "Users select own processed_requests" on public.processed_requests for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users insert own processed_requests" on public.processed_requests for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users delete own processed_requests" on public.processed_requests for delete to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists processed_requests_user_created_idx
  on public.processed_requests (user_id, created_at desc);
