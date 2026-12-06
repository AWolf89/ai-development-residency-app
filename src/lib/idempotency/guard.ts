/**
 * Pure idempotency guard (PenTest F-04, R2 §2). Tested with a fake store — no
 * network. The Supabase-backed store lives in `store.ts`.
 */
import {
  InvalidRequestIdError,
  type IdempotencyStore,
  type RunOnceResult,
} from "./types";

// A request id is a UUID; the client generates it with crypto.randomUUID().
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when `id` is a syntactically valid request id (a UUID). Pure. */
export function isValidRequestId(id: unknown): id is string {
  return typeof id === "string" && UUID_RE.test(id);
}

/**
 * Run `fn` at most once for a given request id (R2 §2).
 *
 * Claims the id first — that insert is the atomic gate against concurrent
 * duplicates. On a duplicate claim, returns `{ status: "duplicate" }` WITHOUT
 * calling `fn`, so there is no second model call and no duplicate write. If `fn`
 * throws, the id is released (best-effort) so a genuinely failed request can be
 * retried, and the original error is re-thrown.
 *
 * NOTE: the claim and `fn` are not a single DB transaction, so a failure
 * part-way through a multi-step `fn` can still leave a partial write that a retry
 * repeats. Making the whole save transactional is tracked separately; this guard
 * removes the common full-duplicate case (an at-least-once redelivery of a
 * completed request).
 */
export async function runOnce<T>(
  store: IdempotencyStore,
  key: { requestId: string; userId: string; operation: string },
  fn: () => Promise<T>
): Promise<RunOnceResult<T>> {
  if (!isValidRequestId(key.requestId)) {
    throw new InvalidRequestIdError();
  }

  const status = await store.claim(key);
  if (status === "duplicate") {
    return { status: "duplicate" };
  }

  try {
    const value = await fn();
    return { status: "executed", value };
  } catch (err) {
    // Release so the failed request can be retried; swallow release errors so the
    // original failure is what surfaces to the caller.
    try {
      await store.release(key.requestId);
    } catch {
      // best-effort — a stuck claim only blocks this one id, and a fresh submit
      // uses a new id.
    }
    throw err;
  }
}
