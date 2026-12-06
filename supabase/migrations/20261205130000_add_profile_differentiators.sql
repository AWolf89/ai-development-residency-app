-- Differentiators (Foundation, build order 48): a curated, evidence-cited set of the user's
-- distinctive strengths. They live on the user's own profile row as JSON — no new table, so no
-- new RLS and no ADR (the existing profiles policies already scope every read/write to the owner,
-- migration 20261107202126). `differentiators` holds the accepted ones (each with the claims that
-- back it); `rejected_differentiators` holds the normalized text of ones the user rejected, so a
-- rejection sticks and is never re-suggested (AC4). Both default to an empty array.

alter table public.profiles
  add column if not exists differentiators jsonb not null default '[]'::jsonb,
  add column if not exists rejected_differentiators jsonb not null default '[]'::jsonb;

comment on column public.profiles.differentiators is
  'Accepted differentiators: JSON array of {text, evidence:[{claimId,title}]}. Written only when the user accepts a suggestion (HITL). [] = none yet.';
comment on column public.profiles.rejected_differentiators is
  'Normalized text of differentiators the user rejected, excluded from future suggestions (AC4). JSON array of strings.';
