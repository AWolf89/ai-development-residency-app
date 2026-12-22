---
status: accepted
date: 2026-12-22
decision-makers: Amanda Wolf
---

# 0038. Feed project context into each file's record proposal

## Context and Problem Statement

`proposeFromFile` ([src/lib/file-analysis/proposal/orchestrator.ts](../../src/lib/file-analysis/proposal/orchestrator.ts))
resolves exactly one file's text and runs a single grounded proposal pass over that file
alone. It cannot see the project's other assigned files or the records already saved, so
when a user works through several files in one project the model re-asks, file by file,
for context it could already have — the "million questions" frustration the user hit on
round 3. The clarification budget caps questions *per file*, but across a populated
project the same dimensions (which project, which employer, what timeframe, individual vs
team) get asked again and again.

The question: **how should a per-file proposal see what the project already knows, so it
stops re-asking answered things — without weakening the document-grounding guarantee,
blowing the token budget, or turning the quick per-file flow into the separate
whole-project analysis (card 37)?**

## Decision Drivers

* Fewer re-asked questions on a file proposed inside a populated project — the actual user
  pain; the same file in an empty project must behave exactly as today (no regression).
* The grounding guarantee is non-negotiable: a record still needs a `<document>` citation
  or it is dropped (`groundProposal`, validate.ts). Context must inform *questions and
  project identity*, never manufacture ungrounded records or strengthen a document-cited
  record's wording.
* R3 §1 token caps and multiplicative-cost discipline: summarise, do not dump. Many files
  × full text is exactly the input blow-up the caps exist to prevent.
* R3 §2 / ADR-0009: one structured call through the existing gateway; no new model path.
* HITL unchanged (R1, ACTIVE): still proposes, never saves; the FSM shape is untouched.
* Resilience: if context can't be gathered, the proposal must still run on the file alone.
* Stay the "quick win" — this is the per-file flow with context, **not** the cross-file
  reconciliation pass, which is the separate, deferred card 37.

## Considered Options

* Structured project-context summary from the existing project hub, injected into the
  prompt as a read-only block (reuses `getProjectHub`)
* Re-read and concatenate every other assigned file's full text into the prompt
* Build a RAG retrieval over the project's evidence and inject only the top-scoring passages

## Decision Outcome

Chosen option: **"Structured project-context summary from the existing project hub, injected
as a read-only block"**, because it removes the re-asking with the smallest, most bounded
change, keeps the grounding gate exactly as it is, and respects the token caps — while
leaving the heavyweight cross-file synthesis to card 37 where it belongs.

Concretely:

1. **Gather, inside `proposeFromFile`, when the file has a `project_id`.** The orchestrator
   looks up the file's project and, best-effort, reads the project hub (`getProjectHub`,
   already RLS-scoped): saved decision records (title · decision · outcome), claim titles,
   learning-moment kinds, and the *other* assigned files' names + captions. Both call sites
   — the single-file Server Action and the project-run orchestrator — benefit with no
   signature change.
2. **Summarise deterministically, never dump.** A pure builder
   (`buildProjectContext`) shapes the hub into a compact, capped block: at most N
   most-recent records, titles/one-liners only, no file bodies. The current file and its
   own already-proposed records are excluded. Truncation is deterministic (newest first,
   hard item cap), so the input stays bounded regardless of project size (AC3).
3. **Inject as a read-only `<project_context>` block** in the `file-proposal` prompt
   (version bump to 1.3.0), wrapped like the other untrusted inputs. New system
   instructions: treat it as **already-known facts** — do **not** re-ask a question whose
   answer is in it, and anchor the proposed project identity to the existing project — but
   it is **not** a grounding source: a record still needs a `<document>` citation, and any
   claim or stronger wording that comes from context (not the document) stays
   `source: 'self_reported'` at `confidence` ≤ medium, exactly as the existing `<user_input>`
   rule already requires.
4. **The grounding gate is unchanged.** `groundProposal` still drops any record without a
   document citation, so context can suppress questions and set project identity but can
   never add an uncited record (AC2).
5. **Best-effort / degrade to file-alone (AC5).** Context gathering is wrapped; any failure
   (or an empty/absent project) yields no context block and today's single-file behaviour,
   with no crash and no blocked flow.
6. **HITL and the FSM are untouched (AC4).** This changes only the *input* to the propose
   step; nothing saves without an explicit accept.

This builds on [ADR-0022](0022-split-evidence-into-claims-and-records-with-a-computed-lifecycle.md)
(the records/claims the hub exposes) and the Auto-propose module (MVP 2 Phase 2). It is the
"option 1 quick win" named in card 36; the "option 2" whole-project reconciliation pass is
[card 37], which stays deferred ([ADR-0035](0035-make-the-project-the-unit-of-the-guided-flow.md)
Tier-3) and is **not** decided here.

### Consequences

* Good, because a file proposed inside a populated project asks materially fewer questions —
  the project's saved answers are visible to the model instead of being re-elicited.
* Good, because the grounding guarantee is literally the same code path: context cannot
  create or strengthen an uncited record, so there is no grounding regression surface.
* Good, because the extra cost is one small bounded read (`getProjectHub`) plus a capped
  text block — no full-file re-reads, no second model call, within the R3 caps.
* Good, because both the single-file and project-run entry points gain it with no API change,
  and an empty project or a failed lookup degrades to exactly today's flow.
* Bad, because the context is a *structured summary*, not the files themselves, so a nuance
  that lives only in another file's body (and was never saved as a record) won't suppress a
  question — that fuller cross-file view is deliberately card 37.
* Bad, because the propose prompt grows a third input block, so its instructions must keep
  the grounding/strengthening boundary crisp; a sloppy prompt could tempt the model to cite
  context as a record source (mitigated by the unchanged `groundProposal` gate and an eval).

### Confirmation

* Unit tests on the pure `buildProjectContext`: it caps item count deterministically,
  excludes the current file and its own proposed records, renders titles/one-liners only
  (no file bodies), and returns an empty result for an empty project.
* An orchestrator test proving **resilience**: when the context lookup throws, `proposeFromFile`
  still runs on the file alone (AC5), and a prompt-render test that the `<project_context>`
  block is present only when context is non-empty.
* An eval (ai-evals golden set): the same file proposed *in a populated project* vs *in
  isolation* asks fewer questions, with **no** grounding regression (every proposed record
  still carries a document citation). Live-model eval remains deferred per the Phase-0 gate;
  the deterministic mock checks run in CI.
* Review confirms the grounding gate (`groundProposal`) and the FSM/HITL shape are unchanged.

## Pros and Cons of the Options

### Structured project-context summary from the project hub, injected as a read-only block

* Good, because it removes the re-asking with a small, bounded change and no new model path.
* Good, because it reuses the already-RLS-scoped `getProjectHub`, so ownership is enforced
  (AC: only the owner's data) by the existing policy, not new code.
* Good, because the grounding gate and HITL are untouched — the blast radius is the prompt
  input and one pure builder.
* Bad, because it sees saved *records*, not raw other-file text, so cross-file nuance that
  was never saved is out of scope (by design — that is card 37).

### Re-read and concatenate every other assigned file's full text into the prompt

* Good, because the model would see everything, the richest possible context.
* Bad, because many/large files blow the input budget and invite truncation and cost/latency
  spikes — exactly the multiplicative-cost failure R3 §1 warns against.
* Bad, because it duplicates, badly, the job card 37 is scoped to do properly (chunking,
  reconciliation, its own HITL over a cross-file result).

### RAG retrieval over the project's evidence, injecting top-scoring passages

* Good, because it would bound the tokens while surfacing the most relevant context.
* Bad, because it is heavy for the "quick win": a new retrieval path, scoring, and eval
  surface for a problem the structured hub summary already solves for the common case.
* Bad, because the project already has a closed-RAG store (ADR-0010) scoped to the Gap Check;
  bending it to proposal-context is a larger design better considered with card 37.

## More Information

Realises the per-file half of the "CEA multi-file project analysis" session (option 1).
Depends on card 34 (files linked to a project are what create a populated project to draw
context from). Leaves the whole-project reconciliation pass to card 37, which stays in
Considering. Revisit if the structured summary proves too thin in practice — the next step
would be card 37's cross-file pass, not fattening this prompt with raw file text.
