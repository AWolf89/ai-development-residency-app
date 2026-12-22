/**
 * Types and schemas for the persisted project brief (card 37.2, ADR-0039).
 *
 * The brief has two layers: an append-only ledger of per-file ENTRIES (the retained detail) and a
 * regenerable SUMMARY view (a cache). This module defines the entry's shape, the Zod schema the
 * model's extraction is validated against (R3 §2 — validate structurally, never trust the model),
 * and the Brief Builder FSM's discriminated-union state + events (R1 — an explicit state machine,
 * not ad-hoc branching). No IO and no `server-only` import, so everything here is unit-tested with
 * canned data (Humble Object, CLAUDE.md §3).
 */
import { z } from "zod";

/**
 * Per-call output-token cap for the single entry-extraction call (R3 §1 — every model call is
 * explicitly bounded). One file's grounded notes are small; a tight cap keeps cost bounded even
 * when analyse fires on upload.
 */
export const BRIEF_ENTRY_MAX_OUTPUT_TOKENS = 1_200;

/**
 * One grounded note in an entry. `source` is a short pointer into THIS file (a quote or location,
 * e.g. "p. 2, Outcomes") that backs the note. A note whose `source` is empty is ungrounded and is
 * dropped before persist (see `groundEntry`), mirroring the `groundProposal` citation gate — the
 * brief must stay grounded even though it is never itself a citation source.
 */
export const briefItemSchema = z.object({
  text: z.string(),
  source: z.string(),
});
export type BriefItem = z.infer<typeof briefItemSchema>;

/**
 * What one analysed file contributes to the project picture: grounded facts, decisions, people, an
 * optional timeframe, and open questions it raised. Each list item carries its own `source`. This
 * is the `content` jsonb stored on a ledger row.
 */
export const briefEntryContentSchema = z.object({
  facts: z.array(briefItemSchema).default([]),
  decisions: z.array(briefItemSchema).default([]),
  people: z.array(briefItemSchema).default([]),
  /** A single optional timeframe note for the file (its span / key dates), grounded like the rest. */
  timeframe: briefItemSchema.nullish(),
  openQuestions: z.array(briefItemSchema).default([]),
});
export type BriefEntryContent = z.infer<typeof briefEntryContentSchema>;

/** A stored ledger row (the shape the store returns; `content` is already grounded). */
export type BriefEntryRecord = {
  id: string;
  projectId: string;
  sourceFileId: string | null;
  content: BriefEntryContent;
  contentHash: string;
  /** Set when a newer entry for the same file replaced this one, or the file was deleted. */
  supersededAt: string | null;
  createdAt: string;
};

/** The persisted summary view row. */
export type BriefRecord = {
  summary: string;
  fingerprint: string;
  version: number;
};

// ── The Brief Builder finite-state machine (R1) ──────────────────────────────────────────────────
//
// A straight-line loop driven by the orchestrator: extract THIS file's entry → idempotently append
// it → regenerate the summary from the project's live entries. The failure states keep a failed
// build from corrupting the ledger: a failure leaves prior entries intact and the summary simply
// stale, to be recovered on the next analyse or read (ADR-0039 §4 step 4).

/** Which step failed (surfaced for logging; terminal `failed` carries it). */
export type BriefBuildStep = "extract" | "append" | "summary";

export type BriefBuilderState =
  | { status: "extracting_entry" }
  | { status: "appending"; entry: BriefEntryContent; contentHash: string }
  | { status: "refreshing_summary"; appended: boolean }
  | { status: "complete"; appended: boolean }
  | { status: "failed"; step: BriefBuildStep; reason: string };

export type BriefBuilderEvent =
  | { type: "entry_extracted"; entry: BriefEntryContent; contentHash: string }
  /** The grounded entry had no citable notes — nothing to append; still refresh the summary. */
  | { type: "entry_empty" }
  | { type: "extract_failed"; reason: string }
  | { type: "appended"; inserted: boolean }
  | { type: "append_failed"; reason: string }
  | { type: "summary_refreshed" }
  | { type: "summary_failed"; reason: string };
