/**
 * Supabase-backed {@link IdempotencyStore} (Humble Object — no logic beyond the
 * SDK calls and the error mapping). RLS scopes `processed_requests` rows to the
 * signed-in user.
 */
import type { createClient } from "@/lib/supabase/server";
import type { ClaimStatus, IdempotencyStore } from "./types";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

// Postgres unique_violation — a request id already claimed (a duplicate delivery).
const UNIQUE_VIOLATION = "23505";

export function createSupabaseIdempotencyStore(
  supabase: ServerClient
): IdempotencyStore {
  return {
    async claim({ requestId, userId, operation }): Promise<ClaimStatus> {
      const { error } = await supabase
        .from("processed_requests")
        .insert({ request_id: requestId, user_id: userId, operation });
      if (!error) return "claimed";
      if (error.code === UNIQUE_VIOLATION) return "duplicate";
      // Any other error (e.g. connectivity) is a real failure — surface it.
      throw error;
    },
    async release(requestId): Promise<void> {
      const { error } = await supabase
        .from("processed_requests")
        .delete()
        .eq("request_id", requestId);
      if (error) throw error;
    },
  };
}
