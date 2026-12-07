/**
 * Client-side request-id generator (PenTest F-04 follow-up).
 *
 * A cost-bearing trigger generates one id per mount and sends it with every
 * delivery of that one submit, so a double-submit or an at-least-once redelivery
 * is deduped server-side. Returns "" when `crypto.randomUUID` is unavailable
 * (older runtime, or the SSR pass before hydration); the server then falls back
 * to running without the guard rather than failing.
 */
export function newRequestId(): string {
  return typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : "";
}
