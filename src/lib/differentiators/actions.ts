"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { StructuredOutputError } from "@/lib/llm/structured";
import { getClaims } from "@/lib/claims/queries";
import { generateDifferentiators, ThinEvidenceError } from "./generate";
import { getSavedDifferentiators } from "./queries";
import { normalizeText } from "./context";
import { differentiatorSchema, MAX_DIFFERENTIATORS } from "./types";
import type { DifferentiatorSuggestion, EvidenceRef } from "./types";

/**
 * Server Actions for Differentiators (Foundation, build order 48). Split so the HITL property holds
 * across the network boundary (R1 §3.4): `generate…` only proposes (never writes), while `accept…`
 * and `reject…` are the separate, explicit curation writes (AC2). Each re-checks auth rather than
 * trusting the caller. Accept re-grounds the evidence against the user's real claims — a tampered
 * payload can never persist an ungrounded differentiator (AC1/AC5). Reject records the text so it
 * is excluded from future suggestions and never reappears (AC4).
 */

export type GenerateDifferentiatorsResult =
  | { ok: true; suggestions: DifferentiatorSuggestion[] }
  | { ok: false; kind: "thin_evidence" | "failed"; error: string };

/** Propose grounded differentiators from the user's evidence. Writes nothing (AC2). */
export async function generateDifferentiatorsAction(): Promise<GenerateDifferentiatorsResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { accepted, rejected, displayName } = await getSavedDifferentiators(
    supabase,
    user.id
  );

  try {
    const suggestions = await generateDifferentiators(
      supabase,
      user.id,
      displayName,
      accepted,
      rejected
    );
    return { ok: true, suggestions };
  } catch (err) {
    if (err instanceof ThinEvidenceError) {
      return {
        ok: false,
        kind: "thin_evidence",
        error:
          "Add a few more records first — there isn't enough evidence yet to infer what sets you apart.",
      };
    }
    console.error("differentiators generation failed", err);
    const error =
      err instanceof StructuredOutputError
        ? "Couldn't generate differentiators that passed our checks. Please try again."
        : "Couldn't generate differentiators right now. Please try again.";
    return { ok: false, kind: "failed", error };
  }
}

export type CurateResult = { ok: true } | { ok: false; error: string };

/** The explicit accept: persist a user-confirmed differentiator, re-grounded against real claims. */
export async function acceptDifferentiatorAction(input: {
  text: string;
  evidence: EvidenceRef[];
}): Promise<CurateResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Re-ground: keep only evidence refs that are the user's real claims, with the current title.
  // Client-supplied refs are never trusted (AC5), and a differentiator with no surviving evidence
  // can't be saved (AC1).
  const claims = await getClaims(supabase, user.id);
  const titleById = new Map(claims.map((c) => [c.id, c.title]));
  const evidence: EvidenceRef[] = [];
  const seen = new Set<string>();
  for (const ref of input.evidence) {
    const title = titleById.get(ref.claimId);
    if (title && !seen.has(ref.claimId)) {
      seen.add(ref.claimId);
      evidence.push({ claimId: ref.claimId, title });
    }
  }

  const parsed = differentiatorSchema.safeParse({ text: input.text, evidence });
  if (!parsed.success) {
    return {
      ok: false,
      error:
        "That differentiator can't be saved — it's empty, too long, or no longer backed by your evidence.",
    };
  }

  const { accepted } = await getSavedDifferentiators(supabase, user.id);
  const key = normalizeText(parsed.data.text);
  if (accepted.some((d) => normalizeText(d.text) === key)) {
    return { ok: true }; // already kept — idempotent
  }
  if (accepted.length >= MAX_DIFFERENTIATORS) {
    return {
      ok: false,
      error: `You can keep up to ${MAX_DIFFERENTIATORS} differentiators — remove one first.`,
    };
  }

  const { error } = await supabase
    .from("profiles")
    .upsert(
      { id: user.id, differentiators: [...accepted, parsed.data] },
      { onConflict: "id" }
    );
  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/dashboard");
  return { ok: true };
}

/** The explicit reject: record the text so it is excluded from future suggestions (AC4). */
export async function rejectDifferentiatorAction(
  text: string
): Promise<CurateResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const key = normalizeText(text);
  if (key.length === 0) {
    return { ok: false, error: "Nothing to reject." };
  }

  const { rejected } = await getSavedDifferentiators(supabase, user.id);
  if (rejected.includes(key)) {
    return { ok: true }; // already rejected — idempotent
  }

  const { error } = await supabase
    .from("profiles")
    .upsert(
      { id: user.id, rejected_differentiators: [...rejected, key] },
      { onConflict: "id" }
    );
  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/dashboard");
  return { ok: true };
}
