import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { getClaims } from "@/lib/claims/queries";
import { runStructured } from "@/lib/llm/run";
import { supabaseSink } from "@/lib/llm/supabase-sink";
import { careerSummary } from "@/lib/llm/prompts/career-summary";
import { buildSummaryContext, hasEvidence, toEvidenceItem } from "./context";
import { careerSummarySchema } from "./types";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** Raised when there is no evidence to ground a summary — the caller shows a placeholder (AC3). */
export class NoEvidenceError extends Error {
  constructor() {
    super("No evidence to summarise yet.");
    this.name = "NoEvidenceError";
  }
}

// A summary is a short paragraph; cap the structured reply tighter than the global default so a
// runaway generation is bounded (R3 §1). ~600 output tokens comfortably covers SUMMARY_MAX_CHARS.
const SUMMARY_MAX_OUTPUT_TOKENS = 600;

/**
 * Generate a grounded career summary for the signed-in user from their own claims. Humble
 * boundary: it reads the evidence (RLS-scoped), delegates shaping to the pure context builder,
 * and runs the gateway's structured pipeline (defensive parse + ≤2 self-correction turns, every
 * call logged to llm_runs). Writes nothing — persisting happens only on an explicit accept, in a
 * separate action. Throws NoEvidenceError when there is nothing to ground, or StructuredOutputError
 * when the model never returns a valid summary within budget (AC4).
 */
export async function generateSummary(
  supabase: ServerClient,
  userId: string,
  displayName: string | null
): Promise<string> {
  const claims = await getClaims(supabase, userId);
  if (!hasEvidence(claims)) {
    throw new NoEvidenceError();
  }

  const evidence = buildSummaryContext(claims.map(toEvidenceItem));

  const { data } = await runStructured({
    prompt: careerSummary,
    input: { displayName, evidence },
    schema: careerSummarySchema,
    sink: supabaseSink,
    userId,
    maxOutputTokens: SUMMARY_MAX_OUTPUT_TOKENS,
  });

  return data.summary;
}
