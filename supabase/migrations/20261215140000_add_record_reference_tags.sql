-- ADR-0037 (AC6) · Attribute competencies to interview-created records.
--
-- Interview / self-reported decision records carry no uploaded file, so they have no
-- `file_reference_tags` and fall entirely under "Unfiled" in the competency facets. This table
-- is the record-side mirror of `file_reference_tags`: per-user links from a decision_record to
-- the career-framework items its answer text evidences (the `reference_items` vocabulary). Rows
-- are written only on the interview's accept path, from the SAME closed-RAG retrieval the file
-- analysis uses (ADR-0010/0020) — no new reasoning, no model call. `competenciesForClaim` then
-- reads these (keyed by the backing record id) exactly as it reads a file's skill tags.
--
-- This is per-user data (like decision_records), so it carries user_id and own-rows RLS.
-- reference_item_id points at the shared, read-only reference table (ADR-0008). Kept intentionally
-- minimal: there is no model confidence or rationale here (retrieval match, not a model proposal).

create table public.record_reference_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  decision_record_id uuid not null references public.decision_records (id) on delete cascade,
  -- the framework / O*NET item this record's text evidences (shared reference data).
  reference_item_id uuid not null references public.reference_items (id) on delete cascade,
  -- denormalised for grouping/display ("all skills for this record") without a join.
  entity_type text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- one current tag per (record, reference item): the idempotent upsert / replace key.
  constraint record_reference_tags_record_item_key unique (decision_record_id, reference_item_id)
);

create index record_reference_tags_user_id_idx
  on public.record_reference_tags (user_id);
create index record_reference_tags_decision_record_id_idx
  on public.record_reference_tags (decision_record_id);
create index record_reference_tags_reference_item_id_idx
  on public.record_reference_tags (reference_item_id);

-- Keep updated_at current on every UPDATE (re-uses the helper from the initial schema).
create trigger record_reference_tags_set_updated_at
  before update on public.record_reference_tags
  for each row execute function public.set_updated_at();

-- Row-level security: a user reads and writes only their own tags.
alter table public.record_reference_tags enable row level security;

create policy "Users read own record_reference_tags"
  on public.record_reference_tags for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users insert own record_reference_tags"
  on public.record_reference_tags for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users update own record_reference_tags"
  on public.record_reference_tags for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own record_reference_tags"
  on public.record_reference_tags for delete to authenticated
  using ((select auth.uid()) = user_id);
