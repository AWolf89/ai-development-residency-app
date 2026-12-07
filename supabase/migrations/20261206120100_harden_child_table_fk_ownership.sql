-- ---------------------------------------------------------------------------
-- Harden child/junction-table write policies with FK-ownership (PenTest F-03, MED).
--
-- These tables verified only `auth.uid() = user_id` on INSERT/UPDATE but did not
-- verify that the client-supplied foreign keys point at rows the caller owns, so a
-- user could create an (attacker-owned) row that references another user's parent.
-- No cross-tenant READ (reads stay owner-scoped), but a write-integrity gap and an
-- inconsistency with tables the project already hardened (claim_evidence,
-- interview_turns, evidence_links file/learning-moment). This brings each flagged
-- table up to that standard.
--
-- Scope: the five Medium-severity tables from the PenTest. The remaining Low /
-- defense-in-depth tables (file_text, extraction_runs, evidence_chunks,
-- role_requirements, record_reviews, interview_sessions) are tracked as a
-- follow-up on the R3 Kanban card. Reads are unchanged everywhere.
-- ---------------------------------------------------------------------------

-- ── record_versions → decision_record_id (NOT NULL) ──────────────────────────
drop policy if exists "Users insert own record_versions" on public.record_versions;
create policy "Users insert own record_versions" on public.record_versions for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.decision_records dr
      where dr.id = decision_record_id and dr.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users update own record_versions" on public.record_versions;
create policy "Users update own record_versions" on public.record_versions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.decision_records dr
      where dr.id = decision_record_id and dr.user_id = (select auth.uid())
    )
  );

-- ── record_requirement_links → decision_record_id + role_requirement_id ──────
drop policy if exists "Users insert own record_requirement_links" on public.record_requirement_links;
create policy "Users insert own record_requirement_links" on public.record_requirement_links for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.decision_records dr
      where dr.id = decision_record_id and dr.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.role_requirements rr
      where rr.id = role_requirement_id and rr.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users update own record_requirement_links" on public.record_requirement_links;
create policy "Users update own record_requirement_links" on public.record_requirement_links for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.decision_records dr
      where dr.id = decision_record_id and dr.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.role_requirements rr
      where rr.id = role_requirement_id and rr.user_id = (select auth.uid())
    )
  );

-- ── evidence_links → add decision_record_id (keep file_id + learning_moment_id) ─
-- decision_record_id is nullable (polymorphic parent), so guard with `is null or`.
drop policy if exists "Users insert own evidence_links" on public.evidence_links;
create policy "Users insert own evidence_links" on public.evidence_links for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      decision_record_id is null
      or exists (
        select 1 from public.decision_records dr
        where dr.id = decision_record_id and dr.user_id = (select auth.uid())
      )
    )
    and (
      file_id is null
      or exists (
        select 1 from public.files f
        where f.id = file_id and f.user_id = (select auth.uid())
      )
    )
    and (
      learning_moment_id is null
      or exists (
        select 1 from public.learning_moments lm
        where lm.id = learning_moment_id and lm.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "Users update own evidence_links" on public.evidence_links;
create policy "Users update own evidence_links" on public.evidence_links for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      decision_record_id is null
      or exists (
        select 1 from public.decision_records dr
        where dr.id = decision_record_id and dr.user_id = (select auth.uid())
      )
    )
    and (
      file_id is null
      or exists (
        select 1 from public.files f
        where f.id = file_id and f.user_id = (select auth.uid())
      )
    )
    and (
      learning_moment_id is null
      or exists (
        select 1 from public.learning_moments lm
        where lm.id = learning_moment_id and lm.user_id = (select auth.uid())
      )
    )
  );

-- ── file_reference_tags → file_id (NOT NULL) ─────────────────────────────────
drop policy if exists "Users insert own file_reference_tags" on public.file_reference_tags;
create policy "Users insert own file_reference_tags" on public.file_reference_tags for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.files f
      where f.id = file_id and f.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users update own file_reference_tags" on public.file_reference_tags;
create policy "Users update own file_reference_tags" on public.file_reference_tags for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.files f
      where f.id = file_id and f.user_id = (select auth.uid())
    )
  );

-- ── missing_info_items → mirror INSERT subject checks onto UPDATE ─────────────
-- INSERT already verifies each subject FK; UPDATE re-checked only user_id, so a
-- user could re-point their own item at another user's subject. Mirror the checks.
drop policy if exists "Users update own missing_info_items" on public.missing_info_items;
create policy "Users update own missing_info_items" on public.missing_info_items for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      decision_record_id is null
      or exists (
        select 1 from public.decision_records dr
        where dr.id = decision_record_id and dr.user_id = (select auth.uid())
      )
    )
    and (
      claim_id is null
      or exists (
        select 1 from public.claims c
        where c.id = claim_id and c.user_id = (select auth.uid())
      )
    )
    and (
      role_requirement_id is null
      or exists (
        select 1 from public.role_requirements rr
        where rr.id = role_requirement_id and rr.user_id = (select auth.uid())
      )
    )
  );
