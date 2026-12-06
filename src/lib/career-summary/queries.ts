import "server-only";
import type { createClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** The user's saved career summary and display name, read for the dashboard. RLS-scoped. */
export type SavedSummary = {
  summary: string | null;
  displayName: string | null;
};

/**
 * Read the signed-in user's saved summary + display name from their profile. A humble read; the
 * row may not exist yet (returns nulls). Row-Level Security guarantees only the owner's row.
 */
export async function getSavedSummary(
  supabase: ServerClient,
  userId: string
): Promise<SavedSummary> {
  const { data } = await supabase
    .from("profiles")
    .select("summary, display_name")
    .eq("id", userId)
    .maybeSingle();

  return {
    summary: data?.summary ?? null,
    displayName: data?.display_name ?? null,
  };
}
