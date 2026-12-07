// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  within,
} from "@testing-library/react";
import AccountMenu from "./AccountMenu";

// The log-out Server Action is a boundary; mock it so the menu is tested in isolation.
vi.mock("@/lib/auth/actions", () => ({ logout: vi.fn() }));

afterEach(() => cleanup());

describe("AccountMenu (build order 52)", () => {
  it("shows the account button with the display name and correct aria (AC1)", () => {
    render(<AccountMenu displayName="Nico" initial="N" />);
    const button = screen.getByRole("button", { name: /Nico/ });
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    // The menu is closed until opened.
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens a menu containing Log out when the button is clicked (AC1/AC2)", () => {
    render(<AccountMenu displayName="Nico" initial="N" />);
    fireEvent.click(screen.getByRole("button", { name: /Nico/ }));

    const menu = screen.getByRole("menu");
    expect(menu.getAttribute("aria-labelledby")).toBe("account-menu-button");
    expect(within(menu).getByRole("button", { name: "Log out" })).toBeTruthy();
    // Once open, MUI marks the trigger aria-hidden (focus trap), so include hidden nodes.
    expect(
      screen
        .getByRole("button", { name: /Nico/, hidden: true })
        .getAttribute("aria-expanded")
    ).toBe("true");
  });

  it("wires Log out to a form that posts to the log-out action (AC2)", () => {
    render(<AccountMenu displayName="Nico" initial="N" />);
    fireEvent.click(screen.getByRole("button", { name: /Nico/ }));

    const logoutButton = screen.getByRole("button", { name: "Log out" });
    expect(logoutButton.getAttribute("type")).toBe("submit");
    // The submit control lives inside a form (which carries the Server Action).
    expect(logoutButton.closest("form")).not.toBeNull();
  });
});
