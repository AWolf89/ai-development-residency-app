# Design: Persisted project brief (a maintained, grounded whole-project picture)

> Status: proposed · Design-review step before build · Pairs with
> [ADR-0039](../adr/0039-maintain-a-persisted-grounded-project-brief-as-an-append-only-ledger.md).
> Realises the "whole project picture" goal that card 37 named, by a continuously
> maintained synthesis instead of one single cross-file pass.

## 1. Problem

A file's proposal and interview still reason mostly one file at a time. [Card 36 / ADR-0038](../adr/0038-feed-project-context-into-each-file-record-proposal.md)
gives each proposal a **derive-on-read** snapshot of the project (saved records + file
captions), which helps, but it is thin (it only sees what has already become a saved record)
and it is recomputed from scratch every call. The user wants the agent to hold **the whole
picture of a project** — one that **grows as files are added** and is **already available** the
next time any step runs, so the interview and proposals stop re-asking what the project already
establishes.

[Card 37](https://app.notion.com) proposed to get that picture from **one big model pass over
every file at once**. [ADR-0035](../adr/0035-make-the-project-the-unit-of-the-guided-flow.md)
rejected that as its "option 3": it is the case most likely to overflow the context window and
truncate (the GF1 / `PROPOSAL_MAX_OUTPUT_TOKENS` lesson), it compounds error across a long
ungrounded pass (R3 multiplicative decay), and a single HITL gate spanning many files invites
rubber-stamping.

The hard requirement from the user: **when the picture is updated, it must not lose detail.**
A naive "AI rewrites the whole brief each time" design loses information every round (a summary
of a summary — the telephone game). The design must make detail loss structurally impossible.

## 2. Goals and non-goals

**Goals**
- A project has a persisted **brief** — a readable whole-project picture — that **grows
  incrementally** as files are analysed and is instantly available to later steps.
- **No detail loss on update** — adding file N must never degrade what files 1…N−1 contributed.
- The brief **narrows questions**: proposals (extending card 36) and the **interview** (new)
  read it as context, so answered things are not re-asked.
- Updating the picture is **bounded cost** (one file at a time), never one giant pass.
- The brief is **grounded** and **never becomes evidence**: it informs questions and shows
  shape; real claims/records still need a real citation (the existing grounding gate is untouched).

**Non-goals**
- No single synchronous "read every file at once" reasoning pass (card 37's rejected option).
- No auto-creation of claims or records from the brief — HITL for evidence is unchanged.
- No distributed-systems machinery — append-only **rows**, not Kafka/event-sourcing/CQRS
  (CLAUDE.md §2.1 anti-cargo-cult).

## 3. Design overview

Split the "project picture" into two layers so the part that could lose detail is never re-done:

1. **The ledger — `project_brief_entries`, append-only.** Each analysed file contributes **its
   own entry**: the agent's grounded notes on what *that file* adds (key facts, decisions,
   people, timeframe, open questions), each pointing back to its `source_file_id`. When file N is
   analysed the agent writes **only file N's entry**; entries for files 1…N−1 are never touched.
   Because the flow only ever **appends**, earlier detail cannot vanish. (Re-analysing a changed
   file writes a **new** entry that *supersedes* the old one; the old row is marked superseded,
   not deleted — still append-only.)
2. **The view — `project_briefs`, regenerable.** One readable summary per project, assembled
   from the ledger. If it ever looks thin it is **rebuilt from the full ledger**, which still
   holds every entry. The summary is disposable; the ledger is the retained detail.

A new **Brief Builder** agent loop runs as a consequence of the existing **Analyze** step
(ADR-0020 / ADR-0036): after a file is analysed it (a) extracts that file's entry in one bounded,
schema-validated, source-cited call and appends it, then (b) refreshes the project summary from
the entries. The brief is then read as **read-only context** by the proposal (extends card 36)
and the interview. The ultimate backstop: the user's **files and saved records remain the source
of truth**, so the entire brief can always be rebuilt from real evidence.

```mermaid
flowchart TD
    UP[Upload / Analyze a file] --> AN[Analyze step: extract text + framework tags, ADR-0020]
    AN --> BB{{Brief Builder loop · R1 FSM, R3 caps}}
    BB -->|1. extract THIS file's entry, grounded + cited| APP[Append one row]
    APP --> LEDGER[(project_brief_entries · APPEND-ONLY · files 1..N-1 untouched)]
    LEDGER -->|2. regenerate from all entries| VIEW[(project_briefs · readable summary · versioned, rebuildable)]
    VIEW -->|read-only context| PROP[Record proposal · extends card 36]
    VIEW -->|read-only context| INT[Reasoning interview · narrows questions]
    DEL[Delete / change a file] -->|supersede/tombstone its entry| LEDGER
    LEDGER -.->|fingerprint mismatch = stale| VIEW
    SRC[(Files + saved records = source of truth)] -.->|worst case: full rebuild| LEDGER
    PROP --> GATE[Grounding gate unchanged: a record still needs a document citation]
    INT --> GATE
```

**No-detail-loss, stated as invariants (enforced by tests):**
- **I1 Append-only:** analysing file N inserts exactly one new entry and performs **zero** writes
  to any other file's entry.
- **I2 Supersede, never destroy:** re-analysing a file marks its prior entry `superseded_at` and
  inserts a new one; no entry row is ever hard-deleted by an update.
- **I3 Rebuildable view:** the summary is a pure-ish regeneration over the current (non-superseded,
  non-tombstoned) entries; deleting the summary and regenerating yields the same information.
- **I4 Source of truth:** the ledger can be reconstructed from files + records; the brief is a
  cache, never the only copy.

## 4. The Brief Builder loop (R1 FSM, R3 caps)

A discriminated-union state + pure `reduce(state, event)` router (same pattern as the interview /
orchestrator FSMs — **not** LangGraph). Steps, each bounded by explicit `maxOutputTokens` and a
timeout (R3 §1), the entry validated by a **Zod** schema with defensive parse (R3 §2):

1. `extracting_entry` → one grounded call over the file text → a `BriefEntry` (facts, decisions,
   people, timeframe, open questions), each item carrying a `source` pointer. Schema-validated;
   anything uncited is dropped before persist (mirrors `groundProposal`).
2. `appending` → idempotent insert into `project_brief_entries` (R2 §2: a client request id /
   `(project_id, source_file_id, content_hash)` unique key, so a retried analyse never
   double-appends).
3. `refreshing_summary` → regenerate `project_briefs.summary` from the project's live entries
   (deterministic assembly of entries + one bounded summarise call), bump `version`, store the
   entry `fingerprint` it was built from.
4. `complete` / `failed` → a failure leaves the ledger intact (prior entries safe) and the brief
   simply stale; the next analyse or an explicit refresh recovers it.

No HITL accept gate is needed to **build** the brief: it creates no claims or records, only
AI-maintained context. (Evidence still passes its agent's accept-only gate, unchanged.)

## 5. Tech choices

| Choice | Why (plain) | Alternative considered |
|---|---|---|
| **Two tables: append-only ledger + regenerable view** | The only way to guarantee no detail loss — we only ever add; the summary is rebuildable | One brief blob the AI rewrites each time → the telephone-game detail loss the user wants to avoid |
| **Brief update rides on the Analyze step** | Analyze already runs per file (flow step 0, and can fire on upload); no brand-new trigger, bounded per-file cost | A separate scheduled/batch job → more moving parts, async workers we don't want |
| **Append guarded by an idempotency key (R2 §2)** | A retried or duplicated analyse must not double-append the same entry | Trust at-least-once delivery → duplicate entries |
| **Zod-validated, source-cited entries (R3 §2)** | Keeps the brief grounded; an uncited note is dropped before it is stored | Prompt-begging for clean output → silent drift |
| **Brief is read-only context, never evidence** | Preserves the grounding guarantee; claims still need real citations | Let the brief seed records → ungrounded claims |
| **Append-only rows, NOT event-sourcing/CQRS/Kafka** | We get the *principle* (immutable history) in this stack; the machinery stays DORMANT (CLAUDE.md §2.1) | Adopt an event-sourcing framework → rule violation, not compliance |

## 6. Data and schema changes

One migration. Both tables RLS own-rows (AC: a user only ever reads/writes their own).

```
project_brief_entries   -- the append-only ledger (the retained detail)
  id              uuid pk
  user_id         uuid  not null            -- RLS owner
  project_id      uuid  not null  (fk projects)
  source_file_id  uuid  null      (fk files) -- the file this entry summarises
  content         jsonb not null            -- grounded notes: facts/decisions/people/timeframe/open-qs, each with a source pointer
  content_hash    text  not null            -- for idempotent append (R2)
  superseded_at   timestamptz null          -- set when a newer entry for the same file replaces it (I2)
  created_at      timestamptz default now()
  unique (project_id, source_file_id, content_hash)   -- de-dupe retries

project_briefs          -- the regenerable readable view (a cache)
  project_id    uuid pk  (fk projects)
  user_id       uuid not null               -- RLS owner
  summary       text not null               -- the readable whole-project picture
  version       int  not null default 1
  fingerprint   text not null               -- hash of the entry set it was built from (staleness check)
  updated_at    timestamptz default now()
```

On **file delete**: a trigger (or the delete path) tombstones/removes the file's entries and
marks the brief stale (fingerprint will mismatch) → regenerated on the next analyse or read. No
decision record or claim is touched.

## 7. Risks and trade-offs

- **Detail loss (the headline risk)** — mitigated structurally by I1–I4: append-only ledger,
  supersede-not-destroy, rebuildable view, files/records as source of truth. This is the whole
  point of the two-layer split.
- **Cost** — one extra bounded call (entry) + one summary refresh per analysed file. Bounded per
  file, but automatic if analyse fires on upload; a throttle/toggle is a separate card.
- **Staleness** — a deleted/changed file could leave the summary briefly behind; the `fingerprint`
  check detects it and the brief regenerates. Reading a slightly-stale brief is safe (it is
  context, not evidence).
- **Grounding drift** — the summary is model-written, so it must never leak into a saved record;
  the unchanged `groundProposal` gate and "brief is not a citation source" rule contain this.
- **Scope creep vs card 37** — this *replaces* card 37's single-pass; card 37 is superseded by
  ADR-0039, not built.

## 8. Testing approach

- **Pure/unit:** the Brief Builder reducer (FSM) to 100% on canned events; the entry grounding
  (drop uncited items); the summary assembler from canned entries; the fingerprint/staleness
  check; the idempotent-append key.
- **Invariants:** I1 (analysing file N writes no other entry — assert the repo is called only for
  N), I2 (re-analyse supersedes, prior row still present), I3 (delete+regenerate summary ⇒ same
  facts), I4 (rebuild ledger from source).
- **Consumption:** proposal/interview read the persisted brief when present and fall back to
  derive-on-read when absent (resilience, like card 36); the grounding gate still drops uncited
  records.
- **Evals (ai-evals golden set):** across a growing multi-file project, (a) **no earlier fact
  disappears** from the brief as files are added, (b) question count drops, (c) no grounding
  regression. Live-model eval deferred per the Phase-0 gate; deterministic mock checks run in CI.

## 9. Kanban cards

One card per buildable piece (build order next to card 37 as decimals; see §10):

- **37.1 — Schema:** migration for `project_brief_entries` (append-only) + `project_briefs`
  (view), RLS own-rows, idempotency unique key.
- **37.2 — Brief Builder loop:** R1 FSM + R3-capped grounded entry extraction (Zod, source-cited)
  and summary refresh; idempotent append; pure reducer unit-tested.
- **37.3 — Trigger on Analyze (+ multi-file):** update the brief as a consequence of the Analyze
  step; analyse each file of a multi-file upload. (Auto-on-upload toggle/throttle noted here.)
- **37.4 — Freshness & deletion:** tombstone a deleted/changed file's entries; fingerprint
  staleness → regenerate.
- **37.5 — Consume the brief:** extend `buildProjectContext` (proposals) and feed the interview;
  fall back to derive-on-read when no brief exists.
- **37.6 — Evals:** no-detail-loss + grounding + question-count golden-set checks.

## 10. Build order & dependencies

Build order **37.1 → 37.6** (decimals keep them beside card 37, per the Kanban build-order
convention). 37.1 (schema) first; 37.2 (loop) depends on it; 37.3 (trigger) depends on 37.2;
37.4 (freshness) and 37.5 (consume) depend on 37.2; 37.6 (evals) last. Card **37** (single-pass)
is **superseded** by ADR-0039 and closed. Builds on card 36 / ADR-0038 (the consumption point)
and the Analyze step (ADR-0020). HITL and the grounding gate are unchanged.
