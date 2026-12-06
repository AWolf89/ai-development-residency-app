import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { storedDifferentiatorsSchema, storedRejectedSchema } from "./types";
import type { SavedDifferentiators } from "./types";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** Saved differentiators plus the display name the prompt grounds on. RLS-scoped to the owner. */
export type SavedDifferentiatorsWithName = SavedDifferentiators & {
  displayName: string | null;
};

/**
 * Read the signed-in user's accepted + rejected differentiators and display name from their
 * profile. A humble read; the row may not exist yet (returns empty lists). The stored JSON is
 * parsed defensively (a malformed column degrades to empty, never crashes the dashboard).
 */
export async function getSavedDifferentiators(
  supabase: ServerClient,
  userId: string
): Promise<SavedDifferentiatorsWithName> {
  const { data } = await supabase
    .from("profiles")
    .select("differentiators, rejected_differentiators, display_name")
    .eq("id", userId)
    .maybeSingle();

  return {
    accepted: storedDifferentiatorsSchema.parse(data?.differentiators ?? []),
    rejected: storedRejectedSchema.parse(data?.rejected_differentiators ?? []),
    displayName: data?.display_name ?? null,
  };
}
