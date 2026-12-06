/**
 * Idempotency primitives (PenTest F-04, CLAUDE.md rule 7 / R2 §2).
 *
 * A cost-bearing mutation claims a client-generated request id before executing;
 * a duplicate delivery of the same id is discarded instead of re-running the
 * model call or the write. The pure decision logic lives in `guard.ts`; the
 * Supabase boundary is the Humble Object in `store.ts`.
 */

/** Raised when a request id is absent or malformed (R3 §4 — typed domain error). */
export class InvalidRequestIdError extends Error {
  constructor(message = "A valid request id is required for this operation.") {
    super(message);
    this.name = "InvalidRequestIdError";
  }
}

export type ClaimStatus = "claimed" | "duplicate";

/**
 * The humble boundary over the `processed_requests` table.
 *
 * `claim` atomically records the id and returns "duplicate" when it already
 * exists (the dedupe gate). `release` removes a just-claimed id so a FAILED
 * request can be retried; normal processing never calls it.
 */
export interface IdempotencyStore {
  claim(params: {
    requestId: string;
    userId: string;
    operation: string;
  }): Promise<ClaimStatus>;
  release(requestId: string): Promise<void>;
}

export type RunOnceResult<T> =
  { status: "executed"; value: T } | { status: "duplicate" };
