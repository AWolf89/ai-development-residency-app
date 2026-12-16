---
status: accepted
date: 2026-12-15
decision-makers: Amanda Wolf
---

# 0037. Derive demonstrated competencies from the Skills & Practices framework, instead of a hand-filed facet

## Context and Problem Statement

The Evidence Profile groups claims under four competency facet tabs — **Leadership /
Delivery / Stakeholders / Technical** — on `/dashboard` and `/dashboard/claims`. The facet
reads from `decision_records.category`, a four-value CHECK enum added in migration
`20261117140000`.

In practice every tab reads **0** while **All** reads the real total (19 at the time of the
QA sweep, finding F3 / card #65). The reason is that **nothing populates `category`
automatically**: it is only ever set by hand through the decision-record form's "Facet
(optional)" dropdown. Both automated capture paths leave it `null`:

* `proposeFromFile` (the guided flow's propose step) proposes records from an upload without a
  category.
* The Reasoning / Decision-Point Interview's save path (`saveRecord` in
  `src/lib/interview/orchestrator.ts`) writes a `decision_records` row from each accepted
  paraphrase (`title/situation/cue/decision/why/outcome`, `source: "self_reported"`) — also
  without a category.

So the facet is a filter that does nothing. The QA fix (card #65, PR #123) added an "Unfiled"
bucket so the counts at least add up honestly — but that only stops the lie; it does not make
the four competency facets meaningful.

Requiring the user to pick a competency for every record is the wrong answer: it is manual
toil, and it is exactly the kind of self-assertion this product avoids in favour of grounded
evidence.

**The question: can competencies be *attributed from grounded evidence* — the way
Demonstrated Skills already are — so the facet populates itself without the user picking, and
without a model guessing per record?**

## Decision Drivers

* AC1 — **No manual picking.** A claim's competencies must be attributed automatically, not
  typed into a dropdown.
* AC2 — **Grounded, not guessed.** Attribution must come from the Tech Fleet Skills &
  Practices framework / O*NET reference data the app already trusts (ADR-0010/0020), not a
  per-record LLM classification. Consistent with "nothing is asserted unless the user or
  evidence backs it."
* AC3 — **Reuse what exists.** The app already derives, on read, the **skills** a claim
  demonstrates — `skillsForClaim(claim, tagsByFile)` / `deriveDemonstratedSkills`
  (`src/lib/demonstrated-skills/`), from the framework "skills" reference tags on a claim's
  source files (ADR-0020). Build on that, don't duplicate it.
* AC4 — **Counts must be honest.** Whatever the facet shows must be true of the claims it
  filters to.
* AC5 — **RLS / own-data only**, like every read today; pure, unit-tested derivation (Humble
  Object, CLAUDE.md §3); no distributed-systems machinery (anti-cargo-cult clause).

## The gap this ADR closes

The four competencies (`leadership/delivery/stakeholders/technical`) are **not** part of the
framework. They appear only in the `category` migration — a hand-picked product taxonomy. The
framework publishes *skills, practices, practice-components, duties, job-functions,
deliverables, activities, specializations, milestones, data-types* (`FRAMEWORK_ENTITIES` in
`src/lib/reference/framework.ts`). So "derive competency from the framework" needs **one new
link**: a rollup from framework entities to a competency axis. That link is the crux and is
captured as the two considered options below.

## Considered Options

* Option A: keep the four buckets and author a curated skill-to-competency rollup
* Option B: drop the four buckets and use the framework's own grouping as the facet

### Option A — Keep the four buckets; author a `skill → competency` rollup

A small, curated, reviewed static map (skill — or its parent job-function/practice — → one of
the four competencies). Then `competenciesForClaim(claim)` = the distinct competencies of the
claim's skill tags, derived on read.

* **Good:** keeps the tidy four-tab UI; fully grounded (the rollup is reviewed reference data,
  not a per-record guess); minimal UI change.
* **Bad:** someone owns and maintains the rollup; four buckets are coarse; the rollup is a
  judgement layer (authored once, but still a layer).

### Option B — Drop the four buckets; use the framework's own grouping as the facet

Use the framework's own job-functions / practices (or a curated subset) as the facets. A
claim's facets are the job-functions its skill tags belong to — straight from framework data,
no new mapping.

* **Good:** most grounded; least to maintain (no authored rollup); the facets are the domain's
  real vocabulary.
* **Bad:** replaces the stable four-tab UI with a framework-driven set (more tabs, less tidy);
  larger UX change and design review.

### Common to both (the real shift)

* **Derive on read, don't store.** Competency becomes a pure projection of the claim's grounded
  skills — matching Demonstrated Skills, the Gap Check, and the health indicators. The stored
  `category` column is **demoted to an optional user override** on top of the derived set (or
  dropped later). No new write path.
* **Multi-valued, not a partition.** A claim demonstrates several skills → several
  competencies, so a claim appears under every competency it demonstrates. Counts therefore do
  **not** sum to the total (sum ≥ total) — which is more truthful, and dissolves the
  "one category per record is too coarse" problem.
* **"Unfiled" gets a real meaning:** claims whose source files carry **no** framework skill
  tags yet — i.e. not-yet-analysed or thin evidence. That is a genuine investigate signal and
  feeds the Investigation Queue, rather than "the user didn't pick."

### Interview-specific wiring (needed by both options)

Interview-created records are `source: "self_reported"` **text**, not a tagged file, so they
carry no skill tags today. To attribute competencies to an **interview answer**, run the
accepted record's text through the **same framework-tagging / closed-RAG retrieval** the
file-analysis pass already uses (ADR-0010/0020), and attach the matched skills to the record.
This is the "interview answers → competencies demonstrated" step, reusing existing retrieval —
no new reasoning.

## Decision Outcome

Chosen option: "Option A: keep the four buckets and author a curated skill-to-competency rollup", because it **derives competencies on read from the claim's grounded framework skill tags and stops
relying on the manual `category` field** (the shift common to both options) while keeping the tidy
four-tab UI unchanged — the smallest grounded change that makes the facet real, and reversible
toward Option B later.

For the rollup, **start with Option A** (author a curated `skill → competency` map, keep the
four-tab UI) as the lowest-UX-risk first step, and treat Option B as a later evolution if the
four buckets prove too coarse. Rationale: A reuses the existing `skillsForClaim` derivation and
the current UI unchanged; it is the smallest grounded change that makes the facet real, and it
is reversible toward B.

This supersedes the role of `category` set by migration `20261117140000`; the "Unfiled" bucket
from card #65 (PR #123) stays, re-interpreted as "no skill tags yet."

### Implementation (card 53.1)

Option A landed as a pure, grounded derivation — **no new migration** (the rollup is static
reference data, not a table):

* `src/lib/competencies/rollup.ts` — the reviewed, complete `skill → competency` map (all 115
  framework skills, keyed by normalized display name). A unit test asserts the map covers every
  published skill and holds no stale entries, so a new framework skill cannot silently fall to
  "Unfiled."
* `src/lib/competencies/derive.ts` — `competenciesForClaim(claim, tagsByFile)` reuses
  `skillsForClaim` (ADR-0020), rolls each grounded skill up via the map, and unions the stored
  `category` as a user override on top of the derived set.
* `src/lib/claims/presentation.ts` — `buildFacetTabs` / `filterClaims` now read the derived
  `competenciesByClaim` (multi-valued; counts no longer partition), and both consumers
  (`/dashboard`, `/dashboard/claims` via `ClaimsBrowser`) derive it server-side.

### Interview-tagging wiring (card 53.1, AC6) — implemented in the stacked follow-up

Shipped separately (it touches the interview save path and retrieval, and is independent of the
rollup above). On the interview's **accept** path, `saveRecord` runs the accepted record's
assembled text through the **same closed-RAG retrieval** the file analysis uses
(`retrieveCandidates`, ADR-0010/0020) — **no model call, no new reasoning** — keeps the matched
framework **skills** (`selectSkillTags`, pure), and writes them to a new, tiny
`record_reference_tags` table (the record-side mirror of `file_reference_tags`, keyed by the
backing `decision_record` id). `skillsForClaim` / `competenciesForClaim` already read a claim's
skills by its source ids; they now also read the backing **record id**, and a page merges the two
tag maps via `getTagsBySource`. So an accepted interview answer populates its competency facets
(and Top Demonstrated Skills) from its own grounded tags instead of only "Unfiled". The tagging is
best-effort (a failure never fails the save) and runs only in the `saving` state, so the HITL gate
(ADR-0013) is unchanged. A record with no retrieval match still surfaces under "Unfiled" — the
honest investigate signal.

## Consequences

* **Good, because** the facet populates itself from evidence; zero manual picking; grounded;
  derive-on-read matches existing patterns; honest multi-competency membership; "Unfiled" becomes a
  real signal; the interview finally contributes to the facet via existing retrieval.
* **Bad, because** Option A needs a curated, maintained rollup (a reference artifact to author
  and review); counts no longer partition (the "sum to total" invariant is replaced by "sum ≥
  total", which the UI copy must reflect); the interview path needs the extra tagging/retrieval
  wiring; `category` changes meaning (override, not source of truth) — a data-model role change,
  which is why it is recorded here.
* **Follow-on:** if Option B is later adopted, revisit the facet UI and this ADR supersedes
  itself accordingly.

## Guardrail / spec alignment

Pure derivation behind the page boundary (CLAUDE.md §3, Humble Object); reuses the grounded
closed-RAG / framework-tagging already in force (ADR-0010/0020); RLS own-data only; introduces
**no** distributed-systems machinery (matrix R2 rows stay DORMANT). No new LLM reasoning — the
only model involvement is the existing retrieval/tagging pass, under its existing R3 caps.
