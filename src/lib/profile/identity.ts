/**
 * Pure identity helpers for the signed-in user's display name (build order 40).
 *
 * A name is identity — captured once at sign-up, then shown read-only with an
 * explicit Edit action — not an always-on, unsaved-looking field. The three
 * concerns that have real logic live here as pure functions so they are
 * unit-tested with canned inputs before anything is wired (Humble Object, TDD):
 *
 *   - {@link validateDisplayName}  — the single Zod-backed gate for a name the
 *     user types (at sign-up or when editing). Structural validation, not
 *     "prompt begging": length-bounded and trimmed.
 *   - {@link resolveDisplayName}   — the one place that decides the user's best
 *     *actual* name across the two stores (their editable `profiles` row and the
 *     auth metadata a Google sign-in carries), or `null` when none exists.
 *   - {@link greetingHeading} / {@link firstName} — personalise a page header by
 *     name, with a graceful fallback when the name is absent.
 *
 * The avatar initial reuses {@link accountInitial} from the auth account module,
 * so there is one definition of "first letter of a name".
 */
import { z } from "zod";
import type { AccountUser } from "@/lib/auth/account";

/**
 * Upper bound on a display name, mirrored by the form's own `maxLength`. Long
 * enough for any real name; short enough that the header and avatar stay sane.
 */
export const DISPLAY_NAME_MAX_LENGTH = 80;

export type DisplayNameResult =
  { ok: true; value: string } | { ok: false; error: string };

// A name is a non-empty, trimmed, length-bounded string. Zod does the structural
// check; `.trim()` also normalises the stored value so leading/trailing spaces
// never reach the database.
const displayNameSchema = z.string().trim().min(1).max(DISPLAY_NAME_MAX_LENGTH);

/**
 * Validate a name the user typed into a clean value, or an error message.
 *
 * Returns a discriminated union rather than throwing, so both the sign-up action
 * and the edit command can map the single first problem to their own surface.
 * Empty (or whitespace-only) and over-long are the two failures; the returned
 * value is always trimmed.
 */
export function validateDisplayName(raw: unknown): DisplayNameResult {
  if (typeof raw !== "string" || raw.trim() === "") {
    return { ok: false, error: "Enter your name." };
  }
  const parsed = displayNameSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Your name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, value: parsed.data };
}

function firstNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

/**
 * The user's best *actual* name, or `null` when they have none yet.
 *
 * The editable `profiles.display_name` wins — it is what the user set or edited.
 * Failing that, the name a Google sign-in carried in auth metadata (`name`, then
 * `full_name`) is used, so a Google user is greeted by name without having typed
 * one. The email address is deliberately *not* treated as a name here: it is a
 * fallback label for the account menu, never a greeting. `null` means "no name"
 * and routes callers to their graceful fallback.
 */
export function resolveDisplayName(
  profileName: string | null | undefined,
  user: AccountUser
): string | null {
  const fromProfile = firstNonEmptyString(profileName);
  if (fromProfile) {
    return fromProfile;
  }
  const meta = user.user_metadata ?? {};
  return firstNonEmptyString(meta.name) ?? firstNonEmptyString(meta.full_name);
}

/** The first whitespace-delimited token of a name (what a greeting uses). */
export function firstName(name: string): string {
  const trimmed = name.trim();
  return trimmed.split(/\s+/)[0] || trimmed;
}

/**
 * The dashboard's H1, personalised by name. With a name it reads
 * "Alex's Career Profile"; with none it falls back to the plain "Career Profile"
 * so a nameless account still gets a correct, un-awkward header.
 */
export function greetingHeading(name: string | null): string {
  const resolved = name?.trim();
  if (!resolved) {
    return "Career Profile";
  }
  return `${firstName(resolved)}\u2019s Career Profile`;
}
