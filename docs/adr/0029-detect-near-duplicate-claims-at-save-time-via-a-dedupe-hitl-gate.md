---
status: proposed
date: 2026-11-30
decision-makers: Amanda Wolf
---

# 0029. Detect near-duplicate claims at save time via a dedupe HITL gate

## Context and Problem Statement

The Guided Flow second-pass audit (GF5, 27 Nov 2026) saved three overlapping claims for one
capability with no dedupe: a propose-path record ("Designed idempotent payment-capture service
with dedupe table") plus two interview recollections about the same service. The interview
never recognised the propose record already existed, so one capability fragmented into three
weak claims.

Every save path already indexes its saved record into the per-user evidence corpus
(`evidence_chunks`, via `indexDecisionRecordEvidence`), and `evidence_hybrid_search` already
retrieves it under RLS. The signal needed to recognise a near-duplicate exists and is
retrievable — but nothing reads it at save time, on either the interview
([ADR-0013](0013-model-the-reasoning-interview-as-an-explicit-fsm.md)) or the propose
([ADR-0022](0022-split-source-evidence-and-claim-with-a-computed-lifecycle.md) /
auto-propose, MVP 2 Phase 2) path. Both are pure `reduce(state, event)` FSMs whose load-bearing
property is HITL isolation — a write (`saving` / `persisting`) is reachable **only** from an
explicit approval, and never shares a step with it ([ADR-0025](0025-propose-learning-moments-from-the-interview-via-a-second-hitl-gate.md)
applied this a second time). Any dedupe step must obey the same rule and must never auto-merge.

## Decision Drivers

* Suggest, never auto-merge — the user decides (HITL), consistent with every other agent gate
* Run the check on **both** writers, with one shared detector (no divergent logic)
* Reuse existing retrieval — no new index, table, or vector infrastructure (anti-cargo-cult)
* Preserve HITL isolation: a write still only follows an explicit user decision, in its own step
* Stay additive: extend the proven FSMs with new states, do not rewrite them
* Keep all detection logic pure and unit-tested (R3 Humble Object / DI)

## Considered Options

* A — Shared pure matcher plus a new isolated dedupe gate in each FSM
* B — Auto-merge near-duplicates server-side (no gate)
* C — Detect only in the interview path (ignore the propose path)
* D — Post-hoc dedupe sweep over saved claims instead of a save-time gate
* E — Full field-level merge of the two narratives as the MVP action

## Decision Outcome

Chosen option: "A — Shared pure matcher plus a new isolated dedupe gate in each FSM", because
it stops fragmentation at the moment it is created, keeps the one detector honest across both
paths, and re-uses the HITL-isolation proof the app already relies on rather than inventing a
parallel mechanism.

1. **Detection (pure, shared).** A new `src/lib/dedupe/` module exposes `candidateQuery(draft)`
   and `pickNearDuplicates(draft, hits)`. The orchestrator retrieves with the existing
   `retrieveEvidence` and feeds the hits in; the matcher keeps only hits backed by a saved record
   (`source_kind = "decision_record"`) that clear a conservative cosine similarity threshold,
   carrying the chunk id for the orchestrator to resolve to the backing `decision_record_id` via
   `evidence_chunks` (the RPC returns source_kind + title, not the record id), excluding the
   draft's own record on a resave, ranked and capped to the top few. Ungrounded candidates are
   dropped — a dedupe suggestion that cannot point at an existing claim is meaningless, exactly
   as reconciliation
   ([ADR-0023](0023-reconcile-new-uploads-against-existing-evidence-and-store-co.md)) drops
   ungrounded flags. No model call: this is retrieval + a deterministic predicate.

2. **FSM gate (pure).** Between the approval and the write, each FSM gains `checking_duplicate`
   → (`no_duplicates` → write) / (`duplicates_found` → `awaiting_dedupe_decision`). From the
   gate, `save_new` goes to the existing write state and `link_existing` goes to a new `linking`
   state. The invariant extends ADR-0013/0025: a write is reachable **only** from an explicit
   user decision (`accept`/`approve` with no duplicate, or `save_new`/`link_existing`), never
   sharing a step with the gate prompt — re-proven by a unit test in each machine.

   **Surfacing (refinement during build).** The interview UI is server-rendered from the DB and
   the gate state is deliberately **not** persisted (no schema change), so detection runs as a
   **read while the confirmation step renders** (`findDuplicatesForDraft`, best-effort) rather
   than inside the `accept` round-trip. When it finds a near-duplicate the page shows the dedupe
   gate; the user's **"Add to existing"** routes through the `link_existing` → `linking` edge and
   **"Save as a new record"** is the ordinary `accept` save (production injects no detector into
   `accept`, so it saves straight through). Behaviour and all ACs are unchanged — only the trigger
   of the read moves from the orchestrator step to the render. A hard reload mid-gate falls back
   to the plain confirmation and the user re-accepts (the read re-runs); nothing is lost.

3. **Link, don't fork (the MVP action).** `link_existing` creates **no** new fragment:
   - interview — the turn is stamped with the chosen existing `decision_record_id` (the field
     already used for idempotency) and marked saved, so the recollection resolves onto the
     existing claim;
   - propose — the proposed record is not created; the new file passage is attached as evidence
     (`evidence_links`) to the existing claim, so it gains a source.

   **Propose surfacing (refinement during build).** The proposal is a **batch reviewed in a client
   dialog**, so — unlike the interview's FSM gate — the per-record dedupe decision rides in the
   **approve payload** (each included record is either created or linked) rather than as new
   proposal-FSM states; the proposal FSM's single writer (`persisting`, reachable only from
   `approve`) is unchanged, so the HITL invariant holds without them. Detection is a read
   (`findProposalDuplicatesAction`, per record) annotating the review; the link is a plain
   `evidence_links` insert — feasible with no schema change because the table has no
   one-link-per-record constraint and already carries `location`.

   Full field-level merge of two narratives (option E) is **deferred** to a follow-up — it is a
   content rewrite with its own HITL and conflict questions, not needed to stop fragmentation.

4. **No schema change.** Detection reuses `evidence_chunks`; linking reuses
   `interview_turns.decision_record_id` and `evidence_links`. Any additive column found necessary
   during test-planning is decided there, not pre-built.

### Consequences

* Good, because one capability stays one claim: the fix lives where the data is written, there is
  one audited detector, and the HITL-isolation proof now covers the dedupe write too.
* Good, because it reuses retrieval already paid for — no new infrastructure — and both save paths
  behave identically.
* Bad, because the interview FSM grows three states and re-proves its invariant, so the app's most
  safety-critical machine is larger and must be re-audited.
* Bad, because a conservative threshold will miss some looser duplicates at first; accepted as the
  safe default, tunable via one named constant against the eval set.
* Bad, because "merge two narratives" is still not possible — only "link"; full field-level merge
  is deferred to a follow-up.
* Neutral, because a false positive costs the user one extra click ("Save as new"); the gate
  suggests, never blocks.

## Rules & specs touched

* **R1** (multi-agent-architectural-rules) — HITL interruption gate + explicit FSM: the new gate
  is a discriminated-union state with pure edges; writes stay isolated.
* **R3** (agentic-runtime-defenses) — SOLID / Humble Object / DI: the matcher is a pure module
  behind injected retrieval; TDD to 100% on the matcher.
* **R2** — idempotency unchanged; `link_existing` reuses the existing idempotency field.
* Companion design: [docs/design/claim-dedupe-on-save.md](../design/claim-dedupe-on-save.md).
