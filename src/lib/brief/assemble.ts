/**
 * Deterministic assembly and hashing for the brief (card 37.2, ADR-0039). Pure and
 * dependency-free so every branch is unit-tested with canned entries (Humble Object, CLAUDE.md §3).
 *
 * The readable summary is assembled DETERMINISTICALLY from the live ledger entries — it is NOT a
 * model rewrite. This is deliberate and is what makes the no-detail-loss guarantee reach the view
 * too: every live entry's grounded notes appear in the summary, so regenerating after a delete
 * yields the same facts (invariant I3), and there is no "summary of a summary" telephone-game
 * degradation. (The design's optional second summarise call is omitted so the view stays a pure,
 * testable regeneration and we add no model spend per file beyond the one entry-extraction call;
 * the one model call per analysed file stays bounded — R3 §1.)
 *
 * Source pointers are intentionally LEFT OUT of the assembled summary text: the brief is read-only
 * context fed to prompts, never a citation source, so it must not hand the model citations to reuse.
 * The pointers are retained on the ledger rows for provenance.
 */
import type { BriefEntryContent, BriefEntryRecord } from "./types";

/**
 * A small, dependency-free stable hash (FNV-1a, 32-bit, hex). Deterministic across runs and
 * environments — used for the content hash (idempotent append) and the entry-set fingerprint
 * (staleness). Not cryptographic; collision risk is irrelevant here (we compare, not secure).
 */
export function stableHash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    // h *= 16777619, kept in 32-bit range.
    h = Math.imul(h, 0x01000193);
  }
  // Unsigned 32-bit hex, zero-padded.
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Canonical string for one entry's grounded content — fixed key order, so the hash is stable. */
function canonicalContent(content: BriefEntryContent): string {
  const item = (i: { text: string; source: string }) =>
    `${i.text}\u0001${i.source}`;
  const list = (items: { text: string; source: string }[]) =>
    items.map(item).join("\u0002");
  return [
    `facts=${list(content.facts)}`,
    `decisions=${list(content.decisions)}`,
    `people=${list(content.people)}`,
    `timeframe=${content.timeframe ? item(content.timeframe) : ""}`,
    `openQuestions=${list(content.openQuestions)}`,
  ].join("\u0003");
}

/** Stable hash of one entry's grounded content — the idempotency key's content component (R2 §2). */
export function contentHash(content: BriefEntryContent): string {
  return stableHash(canonicalContent(content));
}

/**
 * Fingerprint of a live entry set — a stable hash over each entry's id + content hash, order
 * independent. A mismatch against the stored brief's fingerprint means the summary is stale and
 * must regenerate (invariant I3 / freshness).
 */
export function fingerprintEntries(
  entries: { id: string; contentHash: string }[]
): string {
  const parts = entries
    .map((e) => `${e.id}:${e.contentHash}`)
    .sort()
    .join("|");
  return stableHash(parts);
}

const SECTION_LABELS: {
  key: keyof Pick<
    BriefEntryContent,
    "facts" | "decisions" | "people" | "openQuestions"
  >;
  label: string;
}[] = [
  { key: "facts", label: "Key facts" },
  { key: "decisions", label: "Decisions made" },
  { key: "people", label: "People involved" },
  { key: "openQuestions", label: "Open questions" },
];

/**
 * Assemble the readable whole-project summary from the project's LIVE entries. Entries are taken in
 * the order given (the store returns them oldest-first, so earliest files' detail always leads and
 * is never dropped). Within each section, notes are concatenated across every entry, de-duplicated
 * only on an exact-text match (which is not detail loss). Timeframes are collected into their own
 * section. Returns an empty string when there are no entries.
 */
export function assembleSummary(entries: BriefEntryRecord[]): string {
  if (entries.length === 0) return "";

  const lines: string[] = [
    `Project brief — ${entries.length} file(s) analysed.`,
  ];

  for (const { key, label } of SECTION_LABELS) {
    const seen = new Set<string>();
    const bullets: string[] = [];
    for (const entry of entries) {
      for (const item of entry.content[key]) {
        if (seen.has(item.text)) continue;
        seen.add(item.text);
        bullets.push(`- ${item.text}`);
      }
    }
    if (bullets.length > 0) {
      lines.push("", `${label}:`, ...bullets);
    }
  }

  const timeframes: string[] = [];
  const seenTf = new Set<string>();
  for (const entry of entries) {
    const tf = entry.content.timeframe;
    if (tf && !seenTf.has(tf.text)) {
      seenTf.add(tf.text);
      timeframes.push(`- ${tf.text}`);
    }
  }
  if (timeframes.length > 0) {
    lines.push("", "Timeframe:", ...timeframes);
  }

  return lines.join("\n");
}

/**
 * Cap an assembled summary for inclusion in a prompt (R3 §1 — bounded context). Keeps whole lines
 * up to the character budget and appends a truncation note so the model knows the picture is
 * partial. The full summary stays in the store; only the prompt copy is capped.
 */
export function capBriefForPrompt(summary: string, maxChars = 2_000): string {
  if (summary.length <= maxChars) return summary;
  const lines = summary.split("\n");
  const kept: string[] = [];
  let used = 0;
  for (const line of lines) {
    if (used + line.length + 1 > maxChars) break;
    kept.push(line);
    used += line.length + 1;
  }
  kept.push("… (brief truncated)");
  return kept.join("\n");
}
