import type { ProjectHub } from "@/lib/projects/hub";

/**
 * Builds the bounded, read-only project-context summary fed into a single file's record
 * proposal (card 36, ADR-0038), so the model can stop re-asking what the project already
 * answers. Pure and deterministic (Humble Object, R3 §3): no IO, hard item caps, newest
 * first — titles and one-liners only, never file bodies — so the input stays within the
 * R3 §1 token caps regardless of project size.
 *
 * It is advisory context ONLY. It never grounds a record: the document-citation gate
 * (`groundProposal`) is unchanged, and the prompt treats this block as already-known facts
 * for suppressing questions and anchoring project identity, not as a source to cite.
 */

export type ProjectContextCaps = {
  /** Most saved records to include. */
  records: number;
  /** Most other-file lines to include. */
  files: number;
};

/** Default caps — summarise, don't dump (R3 §1). */
export const PROJECT_CONTEXT_CAPS: ProjectContextCaps = {
  records: 8,
  files: 8,
};

/**
 * @param hub            the project's assembled hub (RLS-scoped upstream)
 * @param currentFileId  the file being proposed — excluded from the "other files" list
 * @param caps           deterministic item caps
 * @returns a compact text block, or `null` when the project has no saved records, no other
 *          files, and no learning moments (an empty project adds no context, so the
 *          proposal behaves exactly as today's single-file flow).
 */
export function buildProjectContext(
  hub: ProjectHub,
  currentFileId: string,
  caps: ProjectContextCaps = PROJECT_CONTEXT_CAPS
): string | null {
  // A record's decision and outcome are separate hub sections, both keyed by record id;
  // merge them so each record reads as one line.
  const byId = new Map<
    string,
    { title: string; decision?: string; outcome?: string }
  >();
  for (const d of hub.decisions) {
    byId.set(d.id, { title: d.title, decision: d.decision });
  }
  for (const o of hub.outcomes) {
    const existing = byId.get(o.id);
    if (existing) {
      existing.outcome = o.outcome;
    } else {
      byId.set(o.id, { title: o.title, outcome: o.outcome });
    }
  }
  const records = [...byId.values()].slice(0, caps.records);

  const otherFiles = hub.files
    .filter((f) => f.id !== currentFileId)
    .slice(0, caps.files);

  const momentKinds = hub.moments.map((m) => m.kind);

  // Empty project → no context block (AC: behaviour matches today's single-file flow).
  if (
    records.length === 0 &&
    otherFiles.length === 0 &&
    momentKinds.length === 0
  ) {
    return null;
  }

  const p = hub.project;
  const lines: string[] = [`Project: ${p.name}`];
  if (p.organisation) lines.push(`Organisation: ${p.organisation}`);
  if (p.role) lines.push(`Role: ${p.role}`);
  if (p.dateRangeLabel) lines.push(`Span: ${p.dateRangeLabel}`);
  if (p.summary) lines.push(`Summary: ${p.summary}`);

  if (records.length > 0) {
    lines.push("", "Already-saved records in this project:");
    for (const r of records) {
      let line = `- ${r.title}`;
      if (r.decision) line += `: ${r.decision}`;
      if (r.outcome) line += ` \u2192 ${r.outcome}`;
      lines.push(line);
    }
  }

  if (otherFiles.length > 0) {
    lines.push("", "Other files already in this project:");
    for (const f of otherFiles) {
      lines.push(f.caption ? `- ${f.name} (${f.caption})` : `- ${f.name}`);
    }
  }

  if (momentKinds.length > 0) {
    lines.push("", `Learning moments captured: ${momentKinds.join(", ")}`);
  }

  return lines.join("\n");
}

/**
 * Resilient context resolution (ADR-0038 AC5), split from the Supabase IO via Dependency
 * Injection so it is unit-testable without a database. `loadHub` fetches the file's project
 * hub (or null when the file has no project / none is found); any thrown error — or a null
 * result — yields null, so the caller proposes on the file alone and the flow never breaks.
 */
export async function resolveProjectContext(
  fileId: string,
  loadHub: (fileId: string) => Promise<ProjectHub | null>,
  caps: ProjectContextCaps = PROJECT_CONTEXT_CAPS
): Promise<string | null> {
  try {
    const hub = await loadHub(fileId);
    if (!hub) return null;
    return buildProjectContext(hub, fileId, caps);
  } catch (err) {
    console.error(
      "project-context gather failed; proposing on the file alone",
      err
    );
    return null;
  }
}
