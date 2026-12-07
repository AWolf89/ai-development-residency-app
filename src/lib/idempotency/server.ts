/**
 * Server-side convenience wrapper over {@link runOnce} (PenTest F-04 follow-up).
 *
 * Every cost-bearing Server Action shares one guarding path: when the client sent
 * a valid request id, dedupe replays through the `processed_requests` store;
 * otherwise (an older client, or a trigger that cannot carry an id yet) fall back
 * to running `fn` directly — a degraded but still-working guarantee. Keeping this
 * in one place means each action's own diff is a single call, and the duplicate
 * decision never drifts between actions.
 */
import type { createClient } from "@/lib/supabase/server";
import { isValidRequestId, runOnce } from "./guard";
import { createSupabaseIdempotencyStore } from "./store";
import type { RunOnceResult } from "./types";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Run `fn` at most once for `(requestId, userId, operation)` using the signed-in
 * user's RLS-scoped Supabase client.
 *
 * - A valid `requestId` claims the id first; a duplicate delivery returns
 *   `{ status: "duplicate" }` without calling `fn` (no second model call, no
 *   duplicate row). A failure in `fn` releases the id so a retry works.
 * - An absent/invalid `requestId` runs `fn` directly and reports it as executed,
 *   so the action still works for a client that has not been updated to send one.
 */
export async function guardedRun<T>(
  supabase: ServerClient,
  key: {
    requestId: string | null | undefined;
    userId: string;
    operation: string;
  },
  fn: () => Promise<T>
): Promise<RunOnceResult<T>> {
  if (!isValidRequestId(key.requestId)) {
    const value = await fn();
    return { status: "executed", value };
  }

  const store = createSupabaseIdempotencyStore(supabase);
  return runOnce(
    store,
    { requestId: key.requestId, userId: key.userId, operation: key.operation },
    fn
  );
}
