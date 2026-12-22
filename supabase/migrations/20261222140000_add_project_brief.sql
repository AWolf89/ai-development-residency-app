-- Persisted project brief — a maintained, grounded whole-project picture (card 37.1, ADR-0039).
--
-- Two layers, so the part that could lose detail is never re-done:
--
--   1. project_brief_entries — the APPEND-ONLY ledger (the retained detail). One grounded,
--      source-cited entry per analysed file: what THAT file adds. Analysing file N inserts only
--      file N's entry; entries for files 1..N-1 are never touched, so earlier detail cannot vanish
--      (invariant I1). Re-analysing a changed file inserts a NEW entry and marks the prior one
--      `superseded_at` — the old row is kept, never hard-deleted (invariant I2). Deleting a file
--      tombstones its entries (`superseded_at` set via the delete path) rather than destroying the
--      history outright.
--   2. project_briefs — the REGENERABLE readable view (a cache). One summary per project, assembled
--      deterministically from the live (non-superseded) entries, carrying the entry-set `fingerprint`
--      it was built from so staleness is detectable and it regenerates on the next analyse/read.
--
-- This applies the PRINCIPLE of an immutable append-only history in this stack. It introduces NO
-- distributed-systems machinery — no event-sourcing, CQRS, outbox, or Kafka (CLAUDE.md §2.1; the R2
-- rows stay DORMANT). It is append-only ROWS guarded by an idempotency unique key (R2 §2), nothing
-- more. The brief is AI-maintained context, never evidence: it creates no claims/records, so it
-- needs no HITL accept gate, and the grounding gate that guards real records is untouched.
--
-- Own-rows RLS throughout (a user only ever reads/writes their own brief). Additive migration.

-- ── The append-only ledger ──────────────────────────────────────────────────────────────────────
create table public.project_brief_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  -- The file this entry summarises. Nullable + ON DELETE SET NULL so tombstoned history survives the
  -- file's deletion (the entry is marked superseded by the delete path, not removed with the file).
  source_file_id uuid references public.files (id) on delete set null,
  -- Grounded notes for THIS file: { facts, decisions, people, timeframe, openQuestions }, each item
  -- carrying a `source` pointer into the file. Shape is validated by Zod + the pure grounding/assembler
  -- (src/lib/brief/*), not by the DB — the same humble-object split the rest of the app uses.
  content jsonb not null,
  -- Stable hash of the grounded content; the idempotency key below de-dupes a retried analyse (R2 §2).
  content_hash text not null,
  -- Set when a newer entry for the same file replaces this one (I2), or when the file is deleted.
  superseded_at timestamptz,
  created_at timestamptz not null default now(),
  -- Idempotent append (R2 §2): a retried/duplicated analyse that produces the SAME content for the
  -- SAME file hits this unique key and is discarded rather than appended twice.
  unique (project_id, source_file_id, content_hash)
);
create index project_brief_entries_user_id_idx on public.project_brief_entries (user_id);
create index project_brief_entries_project_idx on public.project_brief_entries (project_id);
-- The common read: a project's LIVE (non-superseded) entries, newest-visible first.
create index project_brief_entries_live_idx
  on public.project_brief_entries (project_id, created_at)
  where superseded_at is null;

alter table public.project_brief_entries enable row level security;

-- Own-rows policies (mirror orchestration_runs / interview_sessions): a user sees and changes only
-- their own entries, and on insert the project the entry hangs off must also be theirs, so an entry
-- can never be attached to another user's project even though own-rows alone would allow the user_id.
create policy "Users read own project_brief_entries" on public.project_brief_entries for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users insert own project_brief_entries" on public.project_brief_entries for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );
create policy "Users update own project_brief_entries" on public.project_brief_entries for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users delete own project_brief_entries" on public.project_brief_entries for delete to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.project_brief_entries is
  'Append-only ledger of the persisted project brief (ADR-0039): one grounded, source-cited entry per analysed file. Analysing file N inserts only file N''s entry (I1); re-analysing supersedes-not-destroys the prior entry (I2). Append-only ROWS only — no event-sourcing/CQRS/Kafka (CLAUDE.md §2.1). Idempotent append via (project_id, source_file_id, content_hash). Own-rows RLS. Context, never evidence.';

-- ── The regenerable readable view ───────────────────────────────────────────────────────────────
create table public.project_briefs (
  project_id uuid primary key references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The readable whole-project picture, assembled deterministically from the live entries.
  summary text not null,
  version int not null default 1,
  -- Hash of the live entry-set this summary was built from; a mismatch means it is stale and must
  -- regenerate on the next analyse/read (I3 freshness).
  fingerprint text not null,
  updated_at timestamptz not null default now()
);
create index project_briefs_user_id_idx on public.project_briefs (user_id);

alter table public.project_briefs enable row level security;

create policy "Users read own project_briefs" on public.project_briefs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users insert own project_briefs" on public.project_briefs for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );
create policy "Users update own project_briefs" on public.project_briefs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users delete own project_briefs" on public.project_briefs for delete to authenticated
  using ((select auth.uid()) = user_id);

create trigger project_briefs_set_updated_at before update on public.project_briefs
  for each row execute function public.set_updated_at();

comment on table public.project_briefs is
  'Regenerable readable view of the persisted project brief (ADR-0039): one summary per project, assembled deterministically from the live project_brief_entries. A cache, never the source of truth — rebuildable from the ledger (which is rebuildable from files+records, I4). `fingerprint` detects staleness (I3). Own-rows RLS.';
