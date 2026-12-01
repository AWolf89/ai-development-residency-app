/**
 * Single source of truth for per-page document titles (WCAG SC 2.4.2, card A11Y-4).
 *
 * The root layout sets a `title.template` of `"%s · ${APP_NAME}"`, so each page only
 * needs to supply the descriptive left-hand part (`STATIC_TITLES.*` for fixed routes,
 * or an `editTitle`/`reviewTitle`/entity name for dynamic ones). Keeping the strings
 * here — rather than inline on each page — lets a plain unit test assert they are all
 * present and distinct without importing heavyweight page/MUI/Supabase modules.
 */

export const APP_NAME = "Career Evidence Agent";

/** The template Next.js wraps every child `title` string in. */
export const TITLE_TEMPLATE = `%s · ${APP_NAME}`;

/**
 * Descriptive title for each fixed (non-dynamic) route. Values are the `%s` part of
 * {@link TITLE_TEMPLATE}; they must stay distinct so no two pages announce the same
 * title to browser tabs, history, or screen readers.
 */
export const STATIC_TITLES = {
  // Public / auth
  login: "Log in",
  signup: "Sign up",
  forgotPassword: "Reset your password",
  resetPassword: "Choose a new password",

  // Dashboard
  dashboard: "Your evidence profile",
  about: "Data & attributions",
  claims: "Review claims",
  files: "Your files",
  flow: "Guided flow",
  gapCheck: "Gap check",
  interview: "Reasoning interview",
  investigations: "Investigations",
  learningMoments: "Learning moments",
  projects: "Projects",
  newDecisionRecord: "New decision record",
  newTargetRole: "New target role",
} as const;

/** Title for an "edit" page, titled by the entity it edits. */
export function editTitle(name: string): string {
  return `Edit ${name}`;
}

/** Title for a decision-record "review" page, titled by the record it reviews. */
export function reviewTitle(name: string): string {
  return `Review ${name}`;
}
