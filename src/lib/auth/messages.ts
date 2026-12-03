/**
 * Fixed auth-redirect messages, looked up by a short code in the URL.
 *
 * Auth redirects (the callback, a failed reset, a completed reset) carry a
 * `?error=`/`?notice=` **code**, not the message text. The login page resolves
 * the code to one of these known strings, so an attacker cannot craft a link
 * that reflects arbitrary text onto the real login screen (content spoofing).
 * Unknown codes resolve to nothing.
 */

const ERROR_MESSAGES: Record<string, string> = {
  expired_link:
    "That sign-in link is invalid or has expired. Please request a new one.",
  invalid_reset:
    "Your reset link is invalid or has expired. Request a new one.",
  oauth_failed:
    "We couldn't start Google sign-in. Please try again, or use your email and password.",
};

const NOTICE_MESSAGES: Record<string, string> = {
  password_updated:
    "Your password has been updated. Please log in with your new password.",
};

export function authErrorMessage(code: string | undefined): string | undefined {
  return code ? ERROR_MESSAGES[code] : undefined;
}

export function authNoticeMessage(
  code: string | undefined
): string | undefined {
  return code ? NOTICE_MESSAGES[code] : undefined;
}
