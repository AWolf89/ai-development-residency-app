import { describe, it, expect } from "vitest";
import { accountDisplayName, accountInitial } from "./account";

describe("accountDisplayName", () => {
  it("prefers a name from user metadata (AC1)", () => {
    expect(
      accountDisplayName({
        email: "nico@example.com",
        user_metadata: { name: "Nico" },
      })
    ).toBe("Nico");
  });

  it("falls back to full_name, then email", () => {
    expect(
      accountDisplayName({
        email: "nico@example.com",
        user_metadata: { full_name: "Nico Wolf" },
      })
    ).toBe("Nico Wolf");
    expect(
      accountDisplayName({ email: "nico@example.com", user_metadata: {} })
    ).toBe("nico@example.com");
  });

  it("falls back to 'Account' when nothing usable is present (AC5)", () => {
    expect(accountDisplayName({ email: null, user_metadata: null })).toBe(
      "Account"
    );
    expect(
      accountDisplayName({ email: "   ", user_metadata: { name: "  " } })
    ).toBe("Account");
  });

  it("ignores non-string metadata values", () => {
    expect(
      accountDisplayName({
        email: "nico@example.com",
        user_metadata: { name: 42 as unknown as string },
      })
    ).toBe("nico@example.com");
  });
});

describe("accountInitial", () => {
  it("returns the uppercase first character", () => {
    expect(accountInitial("nico")).toBe("N");
    expect(accountInitial("Account")).toBe("A");
  });

  it("returns '?' for an empty name", () => {
    expect(accountInitial("   ")).toBe("?");
    expect(accountInitial("")).toBe("?");
  });
});
