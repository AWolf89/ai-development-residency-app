import "server-only";
import { createClient } from "@/lib/supabase/server";
import { runStructured } from "@/lib/llm/run";
import { supabaseSink } from "@/lib/llm/supabase-sink";
import { fileProposal } from "@/lib/llm/prompts/file-proposal";
import { saveProject } from "@/lib/projects/save";
import { createSupabaseProjectRepository } from "@/lib/projects/repository";
import { getProjects, getProjectHub } from "@/lib/projects/queries";
import { resolveProjectContext } from "./project-context";
import { resolveBriefOrFallbackContext } from "@/lib/brief/context";
import { readFreshBriefSummary } from "@/lib/brief/repository";
import { saveDecisionRecord } from "@/lib/decision-records/save";
import { createSupabaseDecisionRecordRepository } from "@/lib/decision-records/repository";
import { indexDecisionRecordEvidence } from "@/lib/decision-records/index-evidence";
import { resolveFileText } from "../orchestrator";
import { groundProposal } from "./validate";
import { persistProposal } from "./persist";
import { proposalOutputSchema, PROPOSAL_MAX_OUTPUT_TOKENS } from "./types";
import type {
  FileProposal,
  ProposalResult,
  ProposedProject,
  ProposedRecord,
} from "./types";
import type { ProposalLink } from "./persist";

// The Auto-propose orchestrator (Humble Object, MVP 2 Phase 2). It performs the IO around the
// pure pieces: resolve a file's text, run ONE grounded proposal pass through the model gateway
// (runStructured + supabaseSink — one model path, ADR-0009), ground the output, and — only on an
// explicit approve — write the project + records through the existing deterministic save paths.
// It holds no control-flow logic; the FSM (machine.ts) and the grounding (validate.ts) do. RLS
// scopes every query to the signed-in owner (AC6).

async function currentUserId(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Proposing records requires a signed-in user.");
  return user.id;
}

/**
 * Best-effort read of a file's project context for the proposal prompt (card 36/ADR-0038, extended
 * by card 37.5/ADR-0039). It now PREFERS the persisted project brief — the richer, always-ready
 * whole-project picture — and falls back to the card-36 derive-on-read hub snapshot when no brief
 * exists yet (a project that predates the brief, or one whose brief has not built). All resilience
 * lives in the DI-tested `resolveBriefOrFallbackContext` / `resolveProjectContext`, so any failure
 * degrades to a file-alone proposal (AC5). The brief is advisory context only — it is NEVER a
 * citation source, and `groundProposal` still drops any record that cites it rather than the file.
 */
async function gatherProjectContext(fileId: string): Promise<string | null> {
  const supabase = await createClient();
  const userId = await currentUserId(supabase);
  const { data: file } = await supabase
    .from("files")
    .select("project_id")
    .eq("id", fileId)
    .maybeSingle();
  const projectId = (file?.project_id as string | null) ?? null;
  if (!projectId) return null;

  const { context } = await resolveBriefOrFallbackContext({
    loadBriefSummary: () => readFreshBriefSummary(projectId),
    loadFallbackContext: () =>
      resolveProjectContext(fileId, () =>
        getProjectHub(supabase, userId, projectId)
      ),
  });
  return context;
}

/**
 * Run one proposal pass for a file: resolve its text (vision for images, cached), then ask the
 * model to propose a project + evidence records, and ground the result. `priorAnswers` carries the
 * user's clarification answers on a re-run. This NEVER writes — it only proposes (AC3).
 */
export async function proposeFromFile(
  fileId: string,
  priorAnswers?: { question: string; answer: string }[]
): Promise<FileProposal> {
  const { text } = await resolveFileText(fileId);
  // card 36 / ADR-0038: when the file belongs to a project, feed what the project already
  // knows into the prompt so the model stops re-asking answered questions. Best-effort —
  // any failure (or an empty/absent project) degrades to today's file-alone flow (AC5).
  const projectContext = await gatherProjectContext(fileId);

  const { data } = await runStructured({
    prompt: fileProposal,
    input: {
      fileText: text,
      priorAnswers,
      projectContext: projectContext ?? undefined,
    },
    schema: proposalOutputSchema,
    sink: supabaseSink,
    // A confident proposal (project + many records) is far larger than the default cap allows;
    // without this the answered path truncates and fails to parse (GF1). See PROPOSAL_MAX_OUTPUT_TOKENS.
    maxOutputTokens: PROPOSAL_MAX_OUTPUT_TOKENS,
  });

  const grounded = groundProposal(data);
  return {
    projectClear: data.projectClear,
    project: grounded.project,
    records: grounded.records,
    questions: data.questions.map((q) => ({
      text: q.text,
      dimension: q.dimension,
    })),
    droppedRecords: grounded.droppedRecords,
  };
}

/**
 * Persist an approved proposal (the HITL save). Reached only from the explicit approve action, so
 * the FSM's `persisting`-only-from-`approve` guarantee holds end to end. Binds the real project +
 * decision-record repositories and delegates to the tested, DI-driven `persistProposal`.
 */
export async function approveProposal(params: {
  fileId: string;
  project: ProposedProject | null;
  /** An existing project the user chose to attach the records to (card 33); mutually exclusive with `project`. */
  existingProjectId?: string | null;
  records: ProposedRecord[];
  links?: ProposalLink[];
}): Promise<ProposalResult> {
  const supabase = await createClient();
  const userId = await currentUserId(supabase);

  const projectRepo = createSupabaseProjectRepository(supabase);
  const recordRepo = createSupabaseDecisionRecordRepository(supabase);

  return persistProposal(
    {
      saveProject: (p) => saveProject(projectRepo, p),
      saveDecisionRecord: (p) => saveDecisionRecord(recordRepo, p),
      // card 33: existing projects (RLS-scoped) so a proposed project with a matching name reuses
      // the existing row instead of inserting a duplicate.
      listProjects: async () => {
        const rows = await getProjects(supabase, userId);
        return rows.map((r) => ({ id: r.id, name: r.name }));
      },
      // GF4: make each saved record searchable, mirroring the manual-form and interview saves,
      // so new evidence reaches the Gap Check / Investigation requirement↔claim matching.
      indexEvidence: (args) => indexDecisionRecordEvidence(args),
      // GF5: attach a duplicate's file passage to an existing record (adds an evidence_link under
      // RLS; the insert's own policy checks the record belongs to the caller).
      linkEvidence: async ({ decisionRecordId, fileId, location }) => {
        const { error } = await supabase.from("evidence_links").insert({
          user_id: userId,
          decision_record_id: decisionRecordId,
          file_id: fileId,
          location,
        });
        if (error) throw new Error(error.message);
      },
    },
    {
      userId,
      fileId: params.fileId,
      project: params.project,
      existingProjectId: params.existingProjectId,
      records: params.records,
      links: params.links,
    }
  );
}
