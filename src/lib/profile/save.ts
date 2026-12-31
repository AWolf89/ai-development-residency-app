/**
 * The display-name write command (build order 40).
 *
 * This is the one mutation behind the profile's Edit action. It follows
 * command/query separation (R3 §3): it returns `void` and signals every failure
 * by *throwing* a domain-specific {@link DisplayNameError} rather than returning
 * an error code, so a caller cannot forget to check a result. The Supabase client
 * is injected (Dependency Inversion), so the command carries all the testable
 * logic — validate, then write — and is unit-tested with a fake client, while the
 * thin Server Action wrapper stays a logic-free boundary.
 *
 * Ownership: the write is a `profiles` upsert keyed on the user's own id using
 * their RLS-scoped client, so a user can only ever write their own row (R2 §1
 * ownership, Supabase RLS). Upsert — not update — so it works whether or not the
 * auto-create-profile trigger has already made the row.
 */
import type { createClient } from "@/lib/supabase/server";
import { validateDisplayName } from "./identity";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** Raised when a display-name save cannot proceed (invalid input or a write failure). */
export class DisplayNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DisplayNameError";
  }
}

/**
 * Persist `rawName` as the signed-in user's display name. Validates first
 * (throws on an empty or over-long name), then upserts the trimmed value onto
 * their own profile row. Throws {@link DisplayNameError} on any failure.
 */
export async function saveDisplayName(
  supabase: ServerClient,
  userId: string,
  rawName: unknown
): Promise<void> {
  const result = validateDisplayName(rawName);
  if (!result.ok) {
    throw new DisplayNameError(result.error);
  }

  const { error } = await supabase
    .from("profiles")
    .upsert({ id: userId, display_name: result.value }, { onConflict: "id" });

  if (error) {
    throw new DisplayNameError("Couldn't save your name. Please try again.");
  }
}
