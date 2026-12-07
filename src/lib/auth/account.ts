/**
 * Pure helpers for the header account menu (build order 52).
 *
 * The signed-in user's best human label and avatar initial, derived from the Supabase
 * auth user. Prefers a name from user metadata, falls back to the email, then a generic
 * "Account" so the menu never renders empty (AC5). Only the authenticated user's own
 * identity is ever passed in (AC6). Pure, so it is unit-tested with canned inputs.
 */

/** The minimal shape of a Supabase auth user this module reads. */
export type AccountUser = {
  email?: string | null;
  user_metadata?: {
    name?: unknown;
    full_name?: unknown;
  } | null;
};

function firstNonEmptyString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

/** The best display name for the account menu: metadata name, else email, else "Account". */
export function accountDisplayName(user: AccountUser): string {
  const meta = user.user_metadata ?? {};
  return (
    firstNonEmptyString(meta.name, meta.full_name, user.email) ?? "Account"
  );
}

/** A single uppercase initial for the avatar, from the display name. */
export function accountInitial(displayName: string): string {
  const char = displayName.trim().charAt(0);
  return char ? char.toUpperCase() : "?";
}
