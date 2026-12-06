import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { getClaims } from "@/lib/claims/queries";
import { runStructured } from "@/lib/llm/run";
import { supabaseSink } from "@/lib/llm/supabase-sink";
import { differentiators as differentiatorsPrompt } from "@/lib/llm/prompts/differentiators";
import {
  buildDifferentiatorContext,
  buildSuggestions,
  hasEnoughEvidence,
  toDiffEvidenceItem,
} from "./context";
import { differentiatorGenerationSchema, MAX_DIFFERENTIATORS } from "./types";
import type { Differentiator, DifferentiatorSuggestion } from "./types";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** Raised when there is too little evidence to infer differentiators — the caller shows the empty state (AC3). */
export class ThinEvidenceError extends Error {
  constructor() {
    super("Not enough evidence to infer differentiators yet.");
    this.name = "ThinEvidenceError";
  }
}

// A handful of short phrases, each with a few citation numbers — bounded well under the global
// default so a runaway generation is capped (R3 §1).
const DIFFERENTIATORS_MAX_OUTPUT_TOKENS = 700;

/**
 * Generate grounded differentiator suggestions for the signed-in user from their own claims.
 * Humble boundary: reads the evidence (RLS-scoped), delegates shaping to the pure context builder,
 * runs the gateway's structured pipeline (defensive parse + ≤2 self-correction turns, logged to
 * llm_runs), then resolves and filters the reply with `buildSuggestions` so nothing ungrounded,
 * already-rejected (AC4), or already-accepted is ever surfaced. Writes nothing — persisting happens
 * only on an explicit accept, in a separate action. Throws ThinEvidenceError when evidence is thin,
 * or StructuredOutputError when the model never returns a valid reply within budget.
 */
export async function generateDifferentiators(
  supabase: ServerClient,
  userId: string,
  displayName: string | null,
  accepted: Differentiator[],
  rejected: string[]
): Promise<DifferentiatorSuggestion[]> {
  const claims = await getClaims(supabase, userId);
  if (!hasEnoughEvidence(claims)) {
    throw new ThinEvidenceError();
  }

  const items = claims.map(toDiffEvidenceItem);
  const evidence = buildDifferentiatorContext(items);

  const { data } = await runStructured({
    prompt: differentiatorsPrompt,
    input: { displayName, evidence, avoid: rejected },
    schema: differentiatorGenerationSchema,
    sink: supabaseSink,
    userId,
    maxOutputTokens: DIFFERENTIATORS_MAX_OUTPUT_TOKENS,
  });

  return buildSuggestions(
    items,
    data.differentiators,
    rejected,
    accepted,
    MAX_DIFFERENTIATORS
  );
}
