# Security review: Role Overview (PR #79)

Date: 2026-11-29
Mode: Task
Scope: The Role Overview change on branch feat/role-overview — the confirm-write path (`confirmJobFunctionAction`, `createSupabaseOverviewRepository.persistJobFunctionCode`), the pure resolver/mappers (`overview.ts`), the reads (`getTargetRoleForOverview`, `buildFrameworkOverview`, `hydrate`), and the pages (`target-roles/[id]/page.tsx`, `ConfirmMatchBanner.tsx`, `OverviewSections.tsx`).
Tools: npm audit (prod + dev), manual review (OWASP Top 10, access control, injection, input validation).

## Summary
| Severity | Open | Fixed | Accepted |
|---|---|---|---|
| Critical | 0 | 0 | 0 |
| High | 0 | 0 | 0 |
| Medium | 0 | 0 | 0 |
| Low | 0 | 1 | 0 |

No Critical or High findings — the release gate is not blocked.

## Findings

### F1: The confirm action stores the client-supplied job-function code without validating it
- Severity: Low
- Status: Fixed
- Location: `src/lib/target-roles/actions.ts` (`confirmJobFunctionAction`) → `src/lib/target-roles/overview.ts` (`confirmJobFunction`) → `src/lib/target-roles/repository.ts` (`persistJobFunctionCode`)
- Risk: When a user confirms a "closest match", the browser sends the suggestion's slug (`code`) and it is written to that user's `target_roles.source_occupation_code` as-is. The server never checks the value is a real framework job-function slug, nor bounds its length. A user could send an arbitrary or oversized string for their own role.
- How an attacker could use it: Only against their own account. The write is scoped by the `target_roles` UPDATE RLS policy (`auth.uid() = user_id`, confirmed in `supabase/migrations/20261107202126_create_initial_schema.sql:139`), so it cannot touch another user's role — passing someone else's role id updates zero rows. The stored value is later used only in a parameterised equality lookup (`getJobFunctionPayload`), so there is no injection and no path traversal; an unrecognised code simply makes the next overview fall back to saved requirements. The realistic impact is a user mislabelling or bloating their own row.
- Analogy: Like letting someone write anything they like on the label of their own locker — it can't open anyone else's locker, and if the label is nonsense the system just ignores it.
- Fix: Applied. `confirmJobFunction` now calls `getJobFunctionPayload(code)` first and persists **only** when the code names a real framework job-function, returning `false` otherwise; `confirmJobFunctionAction` maps `false` to a friendly "could not be matched" error and writes nothing. Validating against real slugs also caps length. Covered by `overview.test.ts` ("does not persist an unrecognised code and reports failure"); 928 tests pass, `overview.ts` at 100% coverage.

## Observations (outside this task - not changed)
- **Dependency scan:** `npm audit --omit=dev` reports **0 vulnerabilities** in shipped/production dependencies. The full `npm audit` lists dev-only advisories (build/test tooling) that are pre-existing and never reach the deployed app; this change added no dependencies. Worth a separate `npm audit fix` pass, but not introduced here and not shipped.
- **No error logging in the target-role Server Actions:** `saveTargetRoleAction`, `deleteTargetRoleAction`, and the new `confirmJobFunctionAction` return a friendly error but log nothing (A09, defence-in-depth). This is a pre-existing pattern across `actions.ts`, left unchanged.
