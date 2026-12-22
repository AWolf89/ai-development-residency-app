---
status: proposed
date: 2026-12-22
decision-makers: Amanda Wolf
---

# 0039. Maintain a persisted, grounded project brief as an append-only ledger

## Context and Problem Statement

Proposals and the interview still reason largely one file at a time.
[ADR-0038](0038-feed-project-context-into-each-file-record-proposal.md) gives each proposal a
**derive-on-read** snapshot of the project, but it is thin (only what has already become a saved
record) and recomputed every call. The user wants the agent to hold **the whole picture of a
project** — one that grows as files are added and is already available the next time any step
runs — so the interview and proposals stop re-asking what the project already establishes.

[ADR-0035](0035-make-the-project-the-unit-of-the-guided-flow.md) deferred the obvious way to get
that picture — one synchronous model pass over every file at once (its rejected "option 3",
tracked as card 37) — because it overflows context and truncates (the GF1 /
`PROPOSAL_MAX_OUTPUT_TOKENS` lesson), compounds error across a long ungrounded pass (R3
multiplicative decay), and forces a single HITL gate over many files (rubber-stamp risk).

The decisive new constraint from the user: **when the picture is updated it must not lose
detail.** The naive design — the agent rewrites the whole brief on each update — loses
information every round (a summary of a summary, the telephone game). The question: **how do we
maintain a persisted whole-project picture that grows with each file, stays grounded, never
becomes evidence, and structurally cannot lose earlier detail — without a single risky
cross-file mega-pass or any distributed-systems machinery?**

## Decision Drivers

* No detail loss on update — adding file N must never degrade what files 1…N−1 contributed
  (the user's headline requirement).
* The picture must be persisted and grow incrementally, available instantly to later steps, and
  must narrow the interview's and proposals' questions.
* Bounded cost — update one file at a time (R3 §1 caps), never one pass stuffed with every file.
* Grounded and non-evidential — the brief informs questions and shows shape, but a saved
  claim/record still needs a real document citation; the existing grounding gate is untouched.
* HITL unchanged (R1, ACTIVE) — building the brief creates no claims/records, so it needs no
  accept gate; evidence still passes its agent's accept-only gate.
* No cargo-culted infrastructure (CLAUDE.md §2.1) — append-only **rows**, not event-sourcing,
  CQRS, or Kafka.
* Resilient and rebuildable — files and saved records stay the source of truth; the brief is a
  cache that can always be reconstructed.

## Considered Options

* Persisted append-only entry ledger plus a regenerable summary view
* A single persisted brief blob the agent rewrites on each update
* Derive-on-read only — extend card 36's snapshot, persist nothing
* One synchronous model pass over all of a project's files at once (card 37)

## Decision Outcome

Chosen option: "Persisted append-only entry ledger plus a regenerable summary view", because it is the only option that makes detail loss structurally impossible while still giving a rich, always-ready whole-project picture at bounded per-file cost.

Concretely:

1. **Two layers.** An append-only ledger `project_brief_entries` holds one grounded, source-cited
   entry per analysed file (what *that* file contributes). A regenerable view `project_briefs`
   holds one readable summary per project, assembled from the ledger. Analysing file N writes
   **only** file N's entry; entries for files 1…N−1 are never touched — detail cannot vanish
   because the flow only appends. Re-analysing a changed file **supersedes** (marks, keeps) its
   prior entry rather than destroying it.
2. **A Brief Builder loop** (R1 FSM: discriminated-union state + pure `reduce(state, event)`,
   **not** LangGraph) runs as a consequence of the existing Analyze step (ADR-0020/0036):
   extract the entry in one bounded, Zod-validated, source-cited call (R3 §1/§2; uncited items
   dropped before persist, mirroring `groundProposal`) → **idempotent append** (R2 §2: a request
   id / `(project_id, source_file_id, content_hash)` unique key, so a retried analyse never
   double-appends) → regenerate the summary from the live entries and bump its version +
   fingerprint.
3. **Consumed as read-only context** by the proposal (extends ADR-0038's `buildProjectContext`)
   and the interview, falling back to derive-on-read when no brief exists yet. The grounding gate
   is unchanged: the brief is never a citation source, and a record still needs a document
   citation.
4. **Freshness** via the summary's `fingerprint` of the entry set it was built from: a deleted or
   changed file tombstones/supersedes its entries, the fingerprint mismatches, and the brief
   regenerates on the next analyse or read. The files and saved records remain the source of
   truth, so the whole brief is rebuildable.

This **supersedes the deferred card-37 option** named in
[ADR-0035](0035-make-the-project-the-unit-of-the-guided-flow.md): the whole-project picture is
delivered by continuous incremental synthesis, not a single cross-file pass. It **builds on**
[ADR-0038](0038-feed-project-context-into-each-file-record-proposal.md) (the consumption point)
and the Analyze step ([ADR-0020](0020-analyze-uploaded-files-into-grounded-framework-tags-with-a-clarification-fsm.md)).

### Consequences

* Good, because detail loss is structurally impossible: append-only entries, supersede-not-destroy,
  a rebuildable summary, and files/records as the source of truth (the user's headline requirement,
  made an invariant rather than a hope).
* Good, because the whole-project picture is always ready and grows per file, so proposals and the
  interview ask materially fewer re-asked questions — the payoff card 37 wanted, without its risks.
* Good, because update cost is bounded per file (one entry call + one summary refresh), avoiding
  the context overflow and multiplicative decay of a single all-files pass.
* Good, because the grounding gate and HITL are untouched — the brief is context, never evidence,
  so it cannot manufacture or strengthen a claim.
* Bad, because it adds two tables, a migration, and a new agent loop — more surface than the
  derive-on-read snapshot, and a model call per analysed file (automatic spend if analyse fires on
  upload; a throttle/toggle is a separate card).
* Bad, because a model-written summary can drift from the evidence; contained by keeping it
  non-evidential and regenerable, but it is a surface to watch in evals.
* Bad, because freshness is now bookkeeping (fingerprint + tombstone on delete) that must track
  file changes without disturbing other files' entries.

### Confirmation

Unit tests to 100% on the Brief Builder reducer; grounding tests that drop uncited entry items;
assembler and fingerprint/staleness tests from canned entries; the idempotent-append key. The
no-detail-loss invariants are pinned by tests: **I1** analysing file N performs zero writes to any
other file's entry; **I2** re-analysing supersedes (prior row still present, not deleted); **I3**
deleting and regenerating the summary yields the same facts; **I4** the ledger is rebuildable from
files + records. Consumption tests assert proposal/interview read the persisted brief when present
and fall back to derive-on-read when absent, with the grounding gate still dropping uncited
records. An ai-evals golden-set check asserts that, across a growing multi-file project, no earlier
fact disappears from the brief, question count drops, and grounding does not regress (live-model
eval deferred per the Phase-0 gate; deterministic mock checks in CI). Review confirms no
event-sourcing/CQRS/Kafka was introduced — append-only rows only (CLAUDE.md §2.1).

## Pros and Cons of the Options

### Persisted append-only entry ledger plus a regenerable summary view

* Good, because only-ever-append makes detail loss structurally impossible, and the summary stays
  rebuildable from the ledger.
* Good, because the picture is persisted and grows per file at bounded cost, and it is grounded
  and non-evidential so the grounding gate is untouched.
* Bad, because it is the most build: two tables, a migration, a new FSM loop, and freshness
  bookkeeping.

### A single persisted brief blob the agent rewrites on each update

* Good, because it is the simplest schema — one text column the agent overwrites.
* Bad, because every rewrite is a summary of a summary, so earlier detail degrades each round —
  exactly the detail loss the user requires us to prevent.
* Bad, because a full rewrite per file is also a larger, less bounded call than appending one
  file's entry.

### Derive-on-read only — extend card 36's snapshot, persist nothing

* Good, because it is the cheapest change — no tables, no new loop, always fresh, no staleness.
* Bad, because it is thin: it only sees what has already become a saved record, not the richer
  per-file notes, so it does not deliver the "whole picture" the user asked for.
* Bad, because it recomputes every call and cannot carry forward open questions or nuance a file
  raised but that never became a record.

### One synchronous model pass over all of a project's files at once (card 37)

* Good, because it is the richest single-shot synthesis — one pass can connect everything directly.
* Bad, because it overflows context and truncates, compounds error across a long ungrounded pass,
  and forces a single HITL gate over many files (ADR-0035's rejection stands).
* Bad, because it is the largest, riskiest build and offers no detail-loss guarantee across updates.

## More Information

Supersedes the deferred card-37 option of
[ADR-0035](0035-make-the-project-the-unit-of-the-guided-flow.md) and builds on
[ADR-0038](0038-feed-project-context-into-each-file-record-proposal.md) (consumption) and
[ADR-0020](0020-analyze-uploaded-files-into-grounded-framework-tags-with-a-clarification-fsm.md)
(the Analyze step the Brief Builder rides on). The append-only ledger applies the *principle* of
immutable history in this stack without adopting event-sourcing/CQRS/Kafka, which stay DORMANT
(CLAUDE.md §2.1). Full design, data model, and the Kanban cards live in
[docs/design/project-brief-synthesis.md](../design/project-brief-synthesis.md). Revisit if the
per-file update cost proves heavy on large projects (add batching/throttling), or if the derived
summary proves to need its own light HITL review before it feeds the interview.
