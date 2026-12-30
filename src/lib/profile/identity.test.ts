import { describe, it, expect } from "vitest";
import {
  DISPLAY_NAME_MAX_LENGTH,
  validateDisplayName,
  resolveDisplayName,
  firstName,
  greetingHeading,
} from "./identity";

describe("validateDisplayName", () => {
  it("accepts a name and returns it trimmed (AC1)", () => {
    expect(validateDisplayName("  Alex Doe  ")).toEqual({
      ok: true,
      value: "Alex Doe",
    });
  });

  it("rejects an empty or whitespace-only name", () => {
    expect(validateDisplayName("")).toEqual({
      ok: false,
      error: "Enter your name.",
    });
    expect(validateDisplayName("   ")).toEqual({
      ok: false,
      error: "Enter your name.",
    });
  });

  it("rejects a non-string input", () => {
    expect(validateDisplayName(undefined).ok).toBe(false);
    expect(validateDisplayName(42).ok).toBe(false);
    expect(validateDisplayName(null).ok).toBe(false);
  });

  it("rejects a name longer than the bound", () => {
    const tooLong = "a".repeat(DISPLAY_NAME_MAX_LENGTH + 1);
    const result = validateDisplayName(tooLong);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain(String(DISPLAY_NAME_MAX_LENGTH));
    }
  });

  it("accepts a name exactly at the bound", () => {
    const atBound = "a".repeat(DISPLAY_NAME_MAX_LENGTH);
    expect(validateDisplayName(atBound)).toEqual({ ok: true, value: atBound });
  });
});

describe("resolveDisplayName", () => {
  it("prefers the editable profile name (AC: existing users)", () => {
    expect(
      resolveDisplayName("Alex", {
        email: "alex@example.com",
        user_metadata: { name: "From Google" },
      })
    ).toBe("Alex");
  });

  it("falls back to Google auth metadata when no profile name is set", () => {
    expect(
      resolveDisplayName(null, {
        email: "alex@example.com",
        user_metadata: { name: "Alex Google" },
      })
    ).toBe("Alex Google");
    expect(
      resolveDisplayName("   ", {
        email: "alex@example.com",
        user_metadata: { full_name: "Alex Full" },
      })
    ).toBe("Alex Full");
  });

  it("never treats the email as a name, returning null when no name exists", () => {
    expect(
      resolveDisplayName(null, {
        email: "alex@example.com",
        user_metadata: {},
      })
    ).toBeNull();
    expect(
      resolveDisplayName(undefined, { email: null, user_metadata: null })
    ).toBeNull();
  });

  it("ignores non-string metadata values", () => {
    expect(
      resolveDisplayName(null, {
        email: "alex@example.com",
        user_metadata: { name: 42 as unknown as string },
      })
    ).toBeNull();
  });
});

describe("firstName", () => {
  it("returns the first token of a full name", () => {
    expect(firstName("Alex Doe")).toBe("Alex");
    expect(firstName("  Alex   Middle Doe ")).toBe("Alex");
    expect(firstName("Cher")).toBe("Cher");
  });
});

describe("greetingHeading", () => {
  it("personalises the header by first name when a name exists (AC: headers greet by name)", () => {
    expect(greetingHeading("Alex Doe")).toBe("Alex\u2019s Career Profile");
  });

  it("falls back to the plain heading when the name is absent (AC: graceful fallback)", () => {
    expect(greetingHeading(null)).toBe("Career Profile");
    expect(greetingHeading("   ")).toBe("Career Profile");
  });
});
