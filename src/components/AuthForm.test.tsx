// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import AuthForm from "./AuthForm";
import type { AuthState } from "@/lib/auth/actions";

// A no-op action: AuthForm only needs `action` for useActionState, and these
// tests exercise the rendered props (not submission), so no Server Action or
// Supabase import is pulled into jsdom.
const noopAction = async (): Promise<AuthState> => ({});
const noopOAuthAction = async (): Promise<void> => {};

const base = {
  action: noopAction,
  title: "Log in",
  submitLabel: "Log in",
  altText: "Need an account?",
  altHref: "/signup",
  altLinkLabel: "Sign up",
} as const;

afterEach(() => cleanup());

describe("AuthForm", () => {
  it("shows a Forgot password link pointing at forgotHref when set", () => {
    render(<AuthForm {...base} forgotHref="/forgot-password" />);
    const link = screen.getByRole("link", { name: /forgot password/i });
    expect(link.getAttribute("href")).toBe("/forgot-password");
  });

  it("omits the Forgot password link when forgotHref is not set", () => {
    render(<AuthForm {...base} />);
    expect(screen.queryByRole("link", { name: /forgot password/i })).toBeNull();
  });

  it("renders a redirect error passed via initialError", () => {
    render(<AuthForm {...base} initialError="That link expired." />);
    expect(screen.getByText("That link expired.")).toBeTruthy();
  });

  it("renders a redirect notice passed via initialNotice", () => {
    render(<AuthForm {...base} initialNotice="Password updated." />);
    expect(screen.getByText("Password updated.")).toBeTruthy();
  });

  it("renders a Continue with Google button when oauthAction is set", () => {
    render(<AuthForm {...base} oauthAction={noopOAuthAction} />);
    expect(
      screen.getByRole("button", { name: /continue with google/i })
    ).toBeTruthy();
  });

  it("omits the Google button when oauthAction is not set", () => {
    render(<AuthForm {...base} />);
    expect(
      screen.queryByRole("button", { name: /continue with google/i })
    ).toBeNull();
  });
});
