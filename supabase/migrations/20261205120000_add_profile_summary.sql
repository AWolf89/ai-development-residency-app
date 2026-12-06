-- Career summary (Foundation, build order 46): a short, evidence-grounded professional
-- summary the user can generate, edit, accept, or regenerate. It lives on the user's own
-- profile row — the only new state this feature needs. Both columns are nullable: a null
-- summary is the honest "not written yet" state (the UI shows a placeholder, never a
-- fabricated bio). No new table, no new RLS: the existing profiles policies already scope
-- every read and write to the owning user (migration 20261107202126).

alter table public.profiles
  add column if not exists summary text,
  add column if not exists summary_updated_at timestamptz;

comment on column public.profiles.summary is
  'User''s evidence-grounded career summary. Null = not written yet (show a placeholder, never fabricate). Persisted only when the user accepts a generated draft.';
comment on column public.profiles.summary_updated_at is
  'When the career summary was last accepted/saved. Null while summary is null.';
