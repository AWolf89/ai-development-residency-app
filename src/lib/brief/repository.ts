import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { runStructured } from "@/lib/llm/run";
import { supabaseSink } from "@/lib/llm/supabase-sink";
import { briefEntry } from "@/lib/llm/prompts/brief-entry";
import { buildBrief, type BuildBriefResult } from "./builder";
import {
  ensureFreshBrief as ensureFresh,
  tombstoneAndRefresh,
  type AppendEntryInput,
  type BriefStore,
  type UpsertBriefInput,
} from "./store";
import {
  briefEntryContentSchema,
  BRIEF_ENTRY_MAX_OUTPUT_TOKENS,
  type BriefEntryContent,
  type BriefEntryRecord,
  type BriefRecord,
} from "./types";

// The brief's `server-only` boundary (card 37.2–37.5, ADR-0039): the Supabase-backed BriefStore and
// the entry points that bind the real model call. All decision logic lives in the pure modules
// (machine/validate/assemble/store/builder); this file is a thin humble boundary over Supabase + the
// one model path (runStructured + supabaseSink, ADR-0009). RLS scopes every query to the owner.

type Db = Awaited<ReturnType<typeof createClient>>;

async function currentUserId(supabase: Db): Promise<string> {
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) throw new Error("The project brief requires a signed-in user.");
  return userId;
}

function nowIso(): string {
  return new Date().toISOString();
}

type EntryRow = {
  id: string;
  project_id: string;
  source_file_id: string | null;
  content: BriefEntryContent;
  content_hash: string;
  superseded_at: string | null;
  created_at: string;
};

function toRecord(row: EntryRow): BriefEntryRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    sourceFileId: row.source_file_id,
    content: row.content,
    contentHash: row.content_hash,
    supersededAt: row.superseded_at,
    createdAt: row.created_at,
  };
}

// The untyped Supabase client (the app passes no generated `Database` type) — brief tables are
// addressed by name, like evidence_links elsewhere.
function createSupabaseBriefStore(supabase: SupabaseClient): BriefStore {
  return {
    async listLiveEntries(projectId) {
      const { data, error } = await supabase
        .from("project_brief_entries")
        .select(
          "id, project_id, source_file_id, content, content_hash, superseded_at, created_at"
        )
        .eq("project_id", projectId)
        .is("superseded_at", null)
        .order("created_at", { ascending: true });
      if (error)
        throw new Error(`listing brief entries failed: ${error.message}`);
      return ((data ?? []) as EntryRow[]).map(toRecord);
    },

    async insertEntryIfNew(input: AppendEntryInput) {
      // Idempotent append (R2 §2): upsert with ignoreDuplicates inserts a new row or, on a
      // (project_id, source_file_id, content_hash) conflict, inserts nothing and returns no row.
      const { data, error } = await supabase
        .from("project_brief_entries")
        .upsert(
          {
            user_id: input.userId,
            project_id: input.projectId,
            source_file_id: input.sourceFileId,
            content: input.content,
            content_hash: input.contentHash,
          },
          {
            onConflict: "project_id,source_file_id,content_hash",
            ignoreDuplicates: true,
          }
        )
        .select("id")
        .maybeSingle();
      if (error)
        throw new Error(`appending brief entry failed: ${error.message}`);
      if (data?.id) return { id: data.id as string, inserted: true };

      // Conflict: the identical entry already exists — fetch its id, insert nothing (idempotent).
      let query = supabase
        .from("project_brief_entries")
        .select("id")
        .eq("project_id", input.projectId)
        .eq("content_hash", input.contentHash);
      query =
        input.sourceFileId === null
          ? query.is("source_file_id", null)
          : query.eq("source_file_id", input.sourceFileId);
      const { data: existing } = await query.maybeSingle();
      return { id: (existing?.id as string) ?? "", inserted: false };
    },

    async supersedeOtherFileEntries(projectId, sourceFileId, keepId) {
      const { data, error } = await supabase
        .from("project_brief_entries")
        .update({ superseded_at: nowIso() })
        .eq("project_id", projectId)
        .eq("source_file_id", sourceFileId)
        .neq("id", keepId)
        .is("superseded_at", null)
        .select("id");
      if (error)
        throw new Error(`superseding brief entries failed: ${error.message}`);
      return (data ?? []).length;
    },

    async tombstoneFileEntries(projectId, sourceFileId) {
      const { data, error } = await supabase
        .from("project_brief_entries")
        .update({ superseded_at: nowIso() })
        .eq("project_id", projectId)
        .eq("source_file_id", sourceFileId)
        .is("superseded_at", null)
        .select("id");
      if (error)
        throw new Error(`tombstoning brief entries failed: ${error.message}`);
      return (data ?? []).length;
    },

    async getBrief(projectId): Promise<BriefRecord | null> {
      const { data, error } = await supabase
        .from("project_briefs")
        .select("summary, fingerprint, version")
        .eq("project_id", projectId)
        .maybeSingle();
      if (error) throw new Error(`loading brief failed: ${error.message}`);
      if (!data) return null;
      return {
        summary: data.summary as string,
        fingerprint: data.fingerprint as string,
        version: data.version as number,
      };
    },

    async upsertBrief(input: UpsertBriefInput) {
      // Bump the version on every regeneration (a monotonic marker; concurrency is not a concern —
      // one owner, serial analyse). Fetch-then-upsert since postgREST cannot increment in place.
      const { data: cur } = await supabase
        .from("project_briefs")
        .select("version")
        .eq("project_id", input.projectId)
        .maybeSingle();
      const version = ((cur?.version as number | undefined) ?? 0) + 1;
      const { error } = await supabase.from("project_briefs").upsert(
        {
          project_id: input.projectId,
          user_id: input.userId,
          summary: input.summary,
          fingerprint: input.fingerprint,
          version,
        },
        { onConflict: "project_id" }
      );
      if (error) throw new Error(`saving brief failed: ${error.message}`);
    },
  };
}

/** The injected model call: extract one file's grounded entry in a single bounded structured pass. */
function createExtractEntry(
  userId: string
): (fileText: string) => Promise<BriefEntryContent> {
  return async (fileText: string) => {
    const { data } = await runStructured({
      prompt: briefEntry,
      input: { fileText },
      schema: briefEntryContentSchema,
      sink: supabaseSink,
      userId,
      // One file's notes are small; a tight per-call cap keeps cost bounded (R3 §1).
      maxOutputTokens: BRIEF_ENTRY_MAX_OUTPUT_TOKENS,
    });
    return data;
  };
}

async function projectIdForFile(
  supabase: Db,
  fileId: string
): Promise<string | null> {
  const { data } = await supabase
    .from("files")
    .select("project_id")
    .eq("id", fileId)
    .maybeSingle();
  return (data?.project_id as string | null) ?? null;
}

export type UpdateBriefResult =
  ({ status: "built" } & BuildBriefResult) | { status: "skipped_no_project" };

/**
 * Update the project brief as a consequence of analysing one file (card 37.3). Reuses the text the
 * Analyze step already resolved (no second vision/extract pass). A file with no project is skipped —
 * the brief is project-scoped. The caller treats any throw as best-effort: a brief failure must
 * never break the Analyze flow.
 */
export async function updateBriefForAnalyzedFile(
  fileId: string,
  fileText: string
): Promise<UpdateBriefResult> {
  const supabase = await createClient();
  const userId = await currentUserId(supabase);
  const projectId = await projectIdForFile(supabase, fileId);
  if (!projectId) return { status: "skipped_no_project" };

  const deps = {
    extractEntry: createExtractEntry(userId),
    store: createSupabaseBriefStore(supabase as unknown as SupabaseClient),
  };
  const result = await buildBrief(deps, {
    userId,
    projectId,
    sourceFileId: fileId,
    fileText,
  });
  return { status: "built", ...result };
}

/**
 * Tombstone a deleted file's brief entries and regenerate the summary (card 37.4). Best-effort:
 * the caller ignores failures so a brief hiccup never blocks a file delete. No-op when the file has
 * no project.
 */
export async function removeFileFromBrief(
  fileId: string,
  projectId: string | null
): Promise<void> {
  if (!projectId) return;
  const supabase = await createClient();
  const userId = await currentUserId(supabase);
  await tombstoneAndRefresh(
    createSupabaseBriefStore(supabase as unknown as SupabaseClient),
    { userId, projectId, sourceFileId: fileId }
  );
}

/**
 * Read a project's brief summary, regenerating it first if the stored fingerprint is stale (card
 * 37.4/37.5). Returns null when the project has no live entries. Best-effort — a failure returns
 * null so the consuming step degrades to derive-on-read.
 */
export async function readFreshBriefSummary(
  projectId: string
): Promise<string | null> {
  try {
    const supabase = await createClient();
    const userId = await currentUserId(supabase);
    return await ensureFresh(
      createSupabaseBriefStore(supabase as unknown as SupabaseClient),
      { userId, projectId }
    );
  } catch (err) {
    console.error("reading project brief failed; falling back", err);
    return null;
  }
}
