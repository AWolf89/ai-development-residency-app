import { describe, it, expect } from "vitest";
import { buildOAuthRedirectTo } from "./oauth";

// Pure-logic unit tests (Humble Object, ADR-0031): no network, no Supabase, no
// Next.js. Covers every branch of the OAuth redirect-target builder. The
// `signInWithGoogle` Server Action only wires this up.

describe("buildOAuthRedirectTo", () => {
  it("builds an absolute callback URL carrying a safe next", () => {
    expect(
      buildOAuthRedirectTo({ host: "app.example.com", proto: "https" })
    ).toBe("https://app.example.com/auth/callback?next=%2Fdashboard");
  });

  it("uses the provided next, URL-encoded", () => {
    expect(
      buildOAuthRedirectTo({
        host: "app.example.com",
        proto: "https",
        next: "/dashboard/files",
      })
    ).toBe("https://app.example.com/auth/callback?next=%2Fdashboard%2Ffiles");
  });

  it("preserves a local http host for development", () => {
    expect(
      buildOAuthRedirectTo({ host: "localhost:3000", proto: "http" })
    ).toBe("http://localhost:3000/auth/callback?next=%2Fdashboard");
  });

  it("defaults the protocol to http when it is missing", () => {
    expect(buildOAuthRedirectTo({ host: "localhost:3000" })).toBe(
      "http://localhost:3000/auth/callback?next=%2Fdashboard"
    );
  });

  it("falls back to /dashboard when next is an open-redirect attempt", () => {
    expect(
      buildOAuthRedirectTo({
        host: "app.example.com",
        proto: "https",
        next: "//evil.example.com",
      })
    ).toBe("https://app.example.com/auth/callback?next=%2Fdashboard");
  });

  it("falls back to /dashboard when next is not a root-relative path", () => {
    expect(
      buildOAuthRedirectTo({
        host: "app.example.com",
        proto: "https",
        next: "https://evil.example.com",
      })
    ).toBe("https://app.example.com/auth/callback?next=%2Fdashboard");
  });

  it("returns null when the host is missing (cannot build an absolute URL)", () => {
    expect(buildOAuthRedirectTo({ host: null, proto: "https" })).toBeNull();
    expect(buildOAuthRedirectTo({ host: undefined })).toBeNull();
    expect(buildOAuthRedirectTo({ host: "", proto: "https" })).toBeNull();
  });
});
