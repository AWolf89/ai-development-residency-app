-- ---------------------------------------------------------------------------
-- Harden requirement_gap_assessments write policies (Week 6 PenTest F-02, HIGH).
--
-- The original INSERT/UPDATE policies checked only `auth.uid() = user_id`, while
-- `role_requirement_id` carries a GLOBAL `unique` constraint. That combination is
-- a cross-tenant save-blocking / upsert-poisoning vector: an attacker inserts a
-- row with THEIR OWN user_id but a VICTIM's role_requirement_id; the unique
-- constraint then blocks the victim's own upsert (the save path upserts on
-- role_requirement_id, and the victim's RLS cannot update the attacker-owned row).
--
-- Fix: require that the referenced role_requirement AND target_role are owned by
-- the caller, matching the claim_evidence pattern (20261122120000). Reads are
-- unchanged (already owner-scoped). Additive: only the two write policies change.
-- ---------------------------------------------------------------------------

drop policy if exists "Users insert own requirement_gap_assessments" on public.requirement_gap_assessments;
create policy "Users insert own requirement_gap_assessments" on public.requirement_gap_assessments for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.role_requirements rr
      where rr.id = role_requirement_id and rr.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.target_roles tr
      where tr.id = target_role_id and tr.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users update own requirement_gap_assessments" on public.requirement_gap_assessments;
create policy "Users update own requirement_gap_assessments" on public.requirement_gap_assessments for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.role_requirements rr
      where rr.id = role_requirement_id and rr.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.target_roles tr
      where tr.id = target_role_id and tr.user_id = (select auth.uid())
    )
  );
