"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { saveDecisionRecord } from "./save";
import { validateDecisionRecord } from "./validation";
import { createSupabaseDecisionRecordRepository } from "./repository";
import { indexDecisionRecordEvidence } from "./index-evidence";
import { tagRecordWithFrameworkSkills } from "./record-reference-tags";
import { runOnce, isValidRequestId } from "@/lib/idempotency/guard";
import { createSupabaseIdempotencyStore } from "@/lib/idempotency/store";

/**
 * Result shape returned to the form via `useActionState`.
 * `error` shows a problem (e.g. a missing required field, AC6); `notice` confirms
 * a successful save.
 */
export type DecisionRecordState = {
  error?: string;
  notice?: string;
};

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Thin Server Action: reads the form, resolves the signed-in user, and delegates
 * to the tested `saveDecisionRecord` orchestration. No business logic lives here.
 *
 * This runs only when the user submits the explicit "Confirm & save" step in the
 * form (AC3): fields are entered and reviewed first, and nothing is written until
 * this action fires.
 */
export async function saveDecisionRecordAction(
  _prevState: DecisionRecordState | undefined,
  formData: FormData
): Promise<DecisionRecordState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const input = {
    title: field(formData, "title"),
    situation: field(formData, "situation"),
    cue: field(formData, "cue"),
    decision: field(formData, "decision"),
    why: field(formData, "why"),
    outcome: field(formData, "outcome"),
    source: field(formData, "source"),
    category: field(formData, "category"),
    isMetric: field(formData, "is_metric"),
    contribution: field(formData, "contribution"),
    attributionNote: field(formData, "attribution_note"),
  };

  const fileId = field(formData, "file_id") || null;
  const location = field(formData, "location") || null;
  const recordId = field(formData, "record_id") || null;
  const projectId = field(formData, "project_id") || null;
  const requestId = field(formData, "request_id");

  // Validate BEFORE claiming an idempotency id (PenTest F-04): a validation
  // failure must not consume the request id, or a corrected resubmit from the
  // same form would be wrongly treated as a duplicate.
  const validated = validateDecisionRecord(input);
  if (!validated.ok) {
    return { error: validated.error };
  }

  const repo = createSupabaseDecisionRecordRepository(supabase);

  // The persisting work, guarded for at-least-once delivery. Throws on a real
  // persistence failure so the guard releases the id and a retry can proceed;
  // indexing is best-effort and never fails the save.
  const persist = async (): Promise<DecisionRecordState> => {
    const result = await saveDecisionRecord(repo, {
      userId: user.id,
      input,
      fileId,
      location,
      recordId,
      projectId,
    });
    if (!result.ok) {
      // Unexpected post-validation — surface generically and release the claim.
      throw new Error(result.error);
    }

    const fields = {
      title: input.title,
      situation: input.situation,
      cue: input.cue || undefined,
      decision: input.decision,
      why: input.why || undefined,
      outcome: input.outcome,
    };

    try {
      await indexDecisionRecordEvidence({
        recordId: result.recordId,
        fields,
      });
    } catch (err) {
      console.error("evidence indexing failed for decision record", err);
    }

    // Attribute competencies (ADR-0037, AC6 / F8): tag this record's text against the framework via
    // the SAME closed-RAG retrieval the file analysis uses (no model call), so its matched skills
    // roll up to the competency facets instead of leaving every manually-added claim under "Unfiled"
    // (the cause of the always-(0) facet tabs). Mirrors the interview accept path; best-effort for
    // the same reason as indexing — the record is already saved, so a tagging failure never fails it.
    // Idempotent replace semantics make this safe on an edit re-save too.
    try {
      await tagRecordWithFrameworkSkills(supabase, {
        recordId: result.recordId,
        userId: user.id,
        fields,
      });
    } catch (err) {
      console.error("framework skill tagging failed for decision record", err);
    }

    revalidatePath("/dashboard");
    return { notice: "Saved." };
  };

  try {
    // When the form carries a valid request id, dedupe replays; otherwise fall
    // back to a plain save so an older client still works (degraded guarantee).
    if (isValidRequestId(requestId)) {
      const store = createSupabaseIdempotencyStore(supabase);
      const outcome = await runOnce(
        store,
        { requestId, userId: user.id, operation: "save_decision_record" },
        persist
      );
      // A duplicate means the first delivery already saved — report success.
      return outcome.status === "duplicate"
        ? { notice: "Saved." }
        : outcome.value;
    }
    return await persist();
  } catch {
    return { error: "Could not save your record. Please try again." };
  }
}
