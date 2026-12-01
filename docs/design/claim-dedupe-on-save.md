# Design — Detect near-duplicate claims at save time (GF5)

> Kanban: `audit: Duplicate/fragmented claims saved with no dedupe (GF5)` · build order 19 ·
> MVP 2 · Foundation (all audiences). Backs [ADR-0029](../adr/0029-detect-near-duplicate-claims-at-save-time-via-a-dedupe-hitl-gate.md).

## 1. Context and problem

The Guided Flow second-pass audit (27 Nov 2026) saved **three overlapping claims** for one
capability with no dedupe:

- "Designed idempotent payment-capture service with dedupe table" (evidence-linked, from the
  **propose** path),
- "Idempotent payment-capture service to stop duplicate charges" (recollection, from the
  **interview**),
- "Reject repeat request ID at capture boundary" (recollection, from the interview).

The interview never noticed the propose record already existed, so one capability fragmented
into three weak claims. Every save path already **indexes** the saved record into the
per-user evidence corpus (`evidence_chunks`, via `indexDecisionRecordEvidence`), so the data
to recognise a near-duplicate is already there and already retrievable — nothing reads it at
save time.

We want: when a new claim closely matches one the user already saved, **offer** to link it to
the existing claim instead of silently creating a parallel fragment — the user decides, the
app never auto-merges.

## 2. Goals / non-goals

**Goals**
- A near-duplicate check runs at claim-save time on **both** writers: the interview
  (`src/lib/interview/`) and the propose/file-analysis path (`src/lib/file-analysis/proposal/`).
- On a likely duplicate, the user is offered **Link to existing** vs **Save as new** in an
  HITL gate, before anything is written.
- The interview grounds on already-saved records so it does not re-propose a claim that
  already exists.
- Detection reuses the existing retrieval (`evidence_hybrid_search` / `retrieveEvidence`); no
  new index, no new table.

**Non-goals (deferred, noted so scope stays honest)**
- **Field-level merge** of two narratives (combine situation/decision/outcome text) — the MVP
  action is *link*, not rewrite. Full merge is a follow-up card.
- Deduping the **existing** three fragments already in a user's data (a one-off cleanup) — out
  of scope; this stops *new* fragments.
- Cross-user matching — RLS keeps retrieval to the signed-in user's own rows; unchanged.

## 3. Approach

Three pieces, mirroring how the second-HITL-gate (ADR-0025) was added without disturbing the
proven FSMs:

### 3.1 Detection — one pure matcher, reused by both paths
A new pure module `src/lib/dedupe/` (Humble Object, no IO):

- `candidateQuery(draft)` → the text to retrieve on (title + decision + outcome of the draft).
- `pickNearDuplicates(draft, hits)` → `DuplicateCandidate[]`: keeps evidence hits that are
  backed by a saved record (`source === "decision_record"`) **and** clear a conservative cosine
  `similarity` threshold (well above the 0.41 relevance floor), carrying the hit's chunk `id` +
  `title` + `score`. Returns them ranked, capped to the top N (e.g. 3).

The orchestrator (the IO boundary) calls `retrieveEvidence(candidateQuery(draft))` and feeds
the hits to `pickNearDuplicates`. Pure in, pure out — unit-tested with canned hits, no model,
no DB. **Resolving a candidate's chunk id to its `decision_record_id`** (the RPC returns only
`source_kind` + title, not the record id) is a small orchestrator lookup over `evidence_chunks`;
it also excludes the draft's own record on a resave and drops any candidate that no longer
resolves to a real record — exactly as reconciliation drops ungrounded flags.

### 3.2 HITL gate — a new isolated state in each FSM
The write states (`saving` in the interview, `persisting` in the proposal) stay the **only**
place a write happens. We insert a dedupe decision **before** them, preserving HITL isolation
(a side effect never shares a step with a prompt):

Interview FSM (`machine.ts`):
```
awaiting_confirmation --accept--> checking_duplicate        (orchestrator retrieves + matches)
checking_duplicate     --no_duplicates--> saving            (today's behaviour, unchanged)
checking_duplicate     --duplicates_found--> awaiting_dedupe_decision   (HITL, carries candidates)
awaiting_dedupe_decision --save_new--> saving               (create a new record, as today)
awaiting_dedupe_decision --link_existing--> linking         (attach to the chosen claim)
linking                --linked--> (continue / learning-moment gate)
```
The proposal FSM gets the same shape per proposed record, between
`awaiting_proposal_review --approve-->` and `persisting`.

**Surfacing (server-rendered UI).** The interview page renders from the DB and the gate state is
not persisted (no schema change), so detection runs as a **read while the confirmation renders**
(`findDuplicatesForDraft`), not inside the `accept` round-trip. A near-duplicate ⇒ the page shows
the dedupe gate: **"Add to existing"** routes through `link_existing → linking`; **"Save as a new
record"** is the ordinary `accept`. A reload mid-gate falls back to the plain confirmation and the
read re-runs — nothing is lost.

The **propose path** is a batch reviewed in a client dialog, so its per-record dedupe decision
rides in the **approve payload** (each included record is created or linked) rather than as
proposal-FSM states — `persisting` stays the single, approve-only writer. Detection
(`findProposalDuplicatesAction`) annotates the review per record; a link is a plain `evidence_links`
insert onto the existing record (no schema change — the table has no one-link-per-record constraint
and already carries `location`).

**Invariant (extends ADR-0013 / ADR-0025):** every write (`saving` / `persisting` / `linking`)
is reachable **only** from an explicit user decision step — `accept`/`approve` when no
duplicate, or `save_new`/`link_existing` from the dedupe gate. No write shares a step with the
gate prompt. A unit test proves no event reaches a write state except those edges.

### 3.3 "Link to existing" — reuse existing linkage, create no fragment
- **Interview:** on `link_existing`, the turn is stamped with the chosen
  `decision_record_id` (the field already used for idempotency) and marked `saved` **without
  creating a new record** — the recollection resolves onto the existing claim rather than
  forking a fragment.
- **Propose:** on `link_existing`, the proposed record is **not** created; instead the new
  file passage is attached as evidence to the existing claim (an `evidence_links` row on the
  matched record), so the existing claim gains a source and the upload is still accounted for.

Both are small deterministic ops added beside the existing save seams and injected like them.

## 4. Architecture

```mermaid
flowchart TD
  subgraph Shared["src/lib/dedupe (pure, reused)"]
    Q[candidateQuery draft] --> M[pickNearDuplicates draft, hits]
  end

  subgraph Interview["Interview path"]
    IA[awaiting_confirmation] -->|accept| IC[checking_duplicate]
    IC -->|retrieveEvidence + matcher| Shared
    IC -->|no_duplicates| IS[saving: new record]
    IC -->|duplicates_found| IG[awaiting_dedupe_decision]
    IG -->|save_new| IS
    IG -->|link_existing| IL[linking: stamp turn w/ existing record]
  end

  subgraph Propose["Propose path"]
    PA[awaiting_proposal_review] -->|approve| PC[checking_duplicate]
    PC -->|retrieveEvidence + matcher| Shared
    PC -->|no_duplicates| PS[persisting: new records]
    PC -->|duplicates_found| PG[awaiting_dedupe_decision]
    PG -->|save_new| PS
    PG -->|link_existing| PL[linking: attach evidence to existing record]
  end

  IS --> DB[(decision_records / claims / evidence)]
  IL --> DB
  PS --> DB
  PL --> DB
```

## 5. Data model
**No schema change.** Reuses `evidence_chunks` (detection + chunk-id→record-id resolution),
`interview_turns.decision_record_id` (interview link), and `evidence_links` (propose link). The
`evidence_hybrid_search` RPC is read as-is (it returns `source_kind`, title, chunk id, score,
similarity — enough to detect; the backing `decision_record_id` is read from `evidence_chunks`
by chunk id in the orchestrator). If build finds `evidence_links` needs a nullable field to mark
a passage attached-after-the-fact, that is an additive migration decided in test-planning —
flagged, not assumed.

## 6. Rules in force (CLAUDE.md)
- **R1 HITL isolation + FSM** — the gate is modelled as new discriminated-union states + pure
  `reduce` edges; writes stay isolated. Load-bearing; unit-tested to 100%.
- **R3 SOLID / Humble Object / DI** — the matcher is a pure module; retrieval, model and DB stay
  behind injected seams.
- **R2 idempotency** — unchanged: the interview's `decision_record_id` guard and the proposal's
  approve-only write still hold; `link_existing` reuses the same idempotency field.
- Anti-cargo-cult: no new store, no vector infra, no saga — reuses the existing retriever.

## 7. Testing
- `dedupe` matcher: pure unit tests — above/below threshold, own-record excluded, ungrounded
  hit dropped, ranking + cap. Target 100% on this critical path.
- Interview FSM: `accept` with/without duplicates; `save_new` and `link_existing` edges; a write
  state is unreachable except via a user decision (invariant test, extends the ADR-0013 test).
- Proposal FSM: same, per proposed record.
- Orchestrator (both): injected fake retriever returns a near-duplicate ⇒ gate is offered;
  `link_existing` writes no new record and attaches to the existing one; `save_new` behaves as
  today. 80% CI floor overall.

## 8. Risks
- **False positives** (gate shown when claims differ) — mitigated by a conservative threshold and
  "Save as new" always being one click; the gate suggests, never blocks.
- **Threshold tuning** — starts conservative (high-similarity only); encoded as one named
  constant so it is easy to adjust with the eval set later.
- **FSM churn** — the interview FSM is the most safety-critical module; changes are additive
  states with the invariant re-proven, not a rewrite.

## Kanban cards
1. **dedupe matcher (pure core, test-first)** — `src/lib/dedupe/`: `candidateQuery` +
   `pickNearDuplicates` with types; 100% unit-tested with canned hits.
2. **Interview dedupe gate** — add `checking_duplicate` / `awaiting_dedupe_decision` / `linking`
   states to the interview FSM + orchestrator wiring + `link_existing` (stamp turn with existing
   record) + the review UI control; invariant test extended.
3. **Propose dedupe gate** — same gate in the proposal FSM + orchestrator + `link_existing`
   (attach evidence to existing record) + the proposal-review UI control.
4. **ADR-0029** — record the decision (this design's companion).
