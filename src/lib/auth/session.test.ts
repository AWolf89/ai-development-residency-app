import { describe, it, expect } from "vitest";
import {
  SESSION_MAX_AGE_MS,
  isSessionExpired,
  isAuthFlowPath,
  shouldForceReauth,
  sessionMarkerCookieOptions,
} from "./session";

// Pure-logic unit tests (Humble Object): no network, no framework, canned inputs.
// Covers every branch of the session-policy helpers (ADR-0030).

describe("isSessionExpired", () => {
  const now = Date.parse("2026-12-01T12:00:00.000Z");

  it("treats a missing timestamp as expired (fails closed)", () => {
    expect(isSessionExpired(null, now, SESSION_MAX_AGE_MS)).toBe(true);
    expect(isSessionExpired(undefined, now, SESSION_MAX_AGE_MS)).toBe(true);
    expect(isSessionExpired("", now, SESSION_MAX_AGE_MS)).toBe(true);
  });

  it("treats an unparseable timestamp as expired", () => {
    expect(isSessionExpired("not-a-date", now, SESSION_MAX_AGE_MS)).toBe(true);
  });

  it("is not expired well within the cap", () => {
    const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();
    expect(isSessionExpired(oneHourAgo, now, SESSION_MAX_AGE_MS)).toBe(false);
  });

  it("is expired exactly at the cap (boundary is inclusive)", () => {
    const exactlyCapAgo = new Date(now - SESSION_MAX_AGE_MS).toISOString();
    expect(isSessionExpired(exactlyCapAgo, now, SESSION_MAX_AGE_MS)).toBe(true);
  });

  it("is expired past the cap", () => {
    const wayPast = new Date(now - SESSION_MAX_AGE_MS - 1000).toISOString();
    expect(isSessionExpired(wayPast, now, SESSION_MAX_AGE_MS)).toBe(true);
  });

  it("is not expired when the sign-in time is in the future (clock skew)", () => {
    const future = new Date(now + 60 * 1000).toISOString();
    expect(isSessionExpired(future, now, SESSION_MAX_AGE_MS)).toBe(false);
  });
});

describe("shouldForceReauth", () => {
  const now = Date.parse("2026-12-01T12:00:00.000Z");
  const fresh = new Date(now - 60 * 60 * 1000).toISOString();
  const stale = new Date(now - SESSION_MAX_AGE_MS - 1000).toISOString();

  it("forces re-auth when the marker is absent, even for a fresh session", () => {
    expect(
      shouldForceReauth({
        hasActiveMarker: false,
        lastSignInAt: fresh,
        now,
        maxAgeMs: SESSION_MAX_AGE_MS,
      })
    ).toBe(true);
  });

  it("does not force re-auth when the marker is present and the session is fresh", () => {
    expect(
      shouldForceReauth({
        hasActiveMarker: true,
        lastSignInAt: fresh,
        now,
        maxAgeMs: SESSION_MAX_AGE_MS,
      })
    ).toBe(false);
  });

  it("forces re-auth when the marker is present but the cap has elapsed", () => {
    expect(
      shouldForceReauth({
        hasActiveMarker: true,
        lastSignInAt: stale,
        now,
        maxAgeMs: SESSION_MAX_AGE_MS,
      })
    ).toBe(true);
  });
});

describe("isAuthFlowPath", () => {
  it("matches the public auth pages and the callback", () => {
    for (const path of [
      "/login",
      "/signup",
      "/forgot-password",
      "/reset-password",
      "/auth/callback",
    ]) {
      expect(isAuthFlowPath(path)).toBe(true);
    }
  });

  it("does not match protected app paths", () => {
    for (const path of ["/dashboard", "/dashboard/files", "/", "/loginx"]) {
      expect(isAuthFlowPath(path)).toBe(false);
    }
  });
});

describe("sessionMarkerCookieOptions", () => {
  it("is a session cookie: no maxAge and no expires", () => {
    const options = sessionMarkerCookieOptions(true);
    expect(options).not.toHaveProperty("maxAge");
    expect(options).not.toHaveProperty("expires");
  });

  it("is httpOnly, lax, and rooted at /", () => {
    const options = sessionMarkerCookieOptions(false);
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.path).toBe("/");
  });

  it("sets secure only in production", () => {
    expect(sessionMarkerCookieOptions(true).secure).toBe(true);
    expect(sessionMarkerCookieOptions(false).secure).toBe(false);
  });
});
