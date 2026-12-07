"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { StructuredOutputError } from "@/lib/llm/structured";
import { generateSummary, NoEvidenceError } from "./generate";
import { getSavedSummary } from "./queries";
import { careerSummarySchema } from "./types";

/**
 * Server Actions for the Career Summary (Foundation, build order 46). Deliberately split so the
 * HITL property holds across the network boundary (R1 §3.4): `generateCareerSummaryAction` only
 * proposes a draft (never writes), and `saveCareerSummaryAction` is the separate, explicit accept
 * that persists (AC2). Each re-checks auth rather than trusting the caller, and the save validates
 * its input with the same Zod schema the model output is held to.
 */

export type GenerateResult =
  | { ok: true; summary: string }
  | { ok: false; kind: "no_evidence" | "failed"; error: string };

/** Generate a grounded draft from the user's evidence. Proposes only — nothing is saved (AC2). */
export async function generateCareerSummaryAction(): Promise<GenerateResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // The display name is read server-side (never trusted from the client) and is the only user
  // text that joins the evidence; everything is wrapped as untrusted inside the prompt (AC6).
  const { displayName } = await getSavedSummary(supabase, user.id);

  try {
    const summary = await generateSummary(supabase, user.id, displayName);
    return { ok: true, summary };
  } catch (err) {
    if (err instanceof NoEvidenceError) {
      return {
        ok: false,
        kind: "no_evidence",
        error: "Add some evidence first — there's nothing to summarise yet.",
      };
    }
    // AC4: a malformed/truncated reply that never validated, or any other failure, leaves the
    // saved summary untouched; the user sees a controlled "try again" and can retry.
    console.error("career summary generation failed", err);
    const error =
      err instanceof StructuredOutputError
        ? "Couldn't generate a summary that passed our checks. Please try again."
        : "Couldn't generate a summary right now. Please try again.";
    return { ok: false, kind: "failed", error };
  }
}

export type SaveResult = { ok: true } | { ok: false; error: string };

/**
 * The explicit accept: persist the summary the user confirmed. The only write in this feature.
 *
 * Naturally idempotent (PenTest F-04): this is an upsert keyed on the profile's primary key, so a
 * replayed save overwrites the same row with the same value — no duplicate row is possible — and
 * the model call lives in the separate `generateCareerSummaryAction`, so a replay spends nothing.
 * It therefore needs no `processed_requests` request id (R2 "Natural Idempotency"); adding one
 * would be redundant machinery (CLAUDE.md anti-cargo-cult clause).
 */
export async function saveCareerSummaryAction(
  summary: string
): Promise<SaveResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const parsed = careerSummarySchema.safeParse({ summary });
  if (!parsed.success) {
    return {
      ok: false,
      error: "That summary can't be saved — it's empty or too long.",
    };
  }

  // Upsert keyed on the user id (works whether or not the profile row exists yet); it sets only
  // the summary columns, so the display name is preserved. RLS guarantees a user writes only
  // their own row.
  const { error } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      summary: parsed.data.summary,
      summary_updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/dashboard");
  return { ok: true };
}
