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
// The Edit dialog is tested on its own; stub it so this suite stays focused on the menu.
vi.mock("./EditNameDialog", () => ({
  default: ({ open }: { open: boolean }) =>
    open ? <div data-testid="edit-name-dialog" /> : null,
}));

afterEach(() => cleanup());

describe("AccountMenu (build order 52)", () => {
  it("shows the account button with the display name and correct aria (AC1)", () => {
    render(<AccountMenu displayName="Nico" initial="N" currentName="Nico" />);
    const button = screen.getByRole("button", { name: /Nico/ });
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    // The menu is closed until opened.
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens a menu containing Edit name and Log out when the button is clicked (AC1/AC2)", () => {
    render(<AccountMenu displayName="Nico" initial="N" currentName="Nico" />);
    fireEvent.click(screen.getByRole("button", { name: /Nico/ }));

    const menu = screen.getByRole("menu");
    expect(menu.getAttribute("aria-labelledby")).toBe("account-menu-button");
    expect(
      within(menu).getByRole("menuitem", { name: "Edit name" })
    ).toBeTruthy();
    expect(within(menu).getByRole("button", { name: "Log out" })).toBeTruthy();
    // Once open, MUI marks the trigger aria-hidden (focus trap), so include hidden nodes.
    expect(
      screen
        .getByRole("button", { name: /Nico/, hidden: true })
        .getAttribute("aria-expanded")
    ).toBe("true");
  });

  it("wires Log out to a form that posts to the log-out action (AC2)", () => {
    render(<AccountMenu displayName="Nico" initial="N" currentName="Nico" />);
    fireEvent.click(screen.getByRole("button", { name: /Nico/ }));

    const logoutButton = screen.getByRole("button", { name: "Log out" });
    expect(logoutButton.getAttribute("type")).toBe("submit");
    // The submit control lives inside a form (which carries the Server Action).
    expect(logoutButton.closest("form")).not.toBeNull();
  });

  it("opens the Edit-name dialog from the menu (build order 40)", () => {
    render(<AccountMenu displayName="Nico" initial="N" currentName="Nico" />);
    expect(screen.queryByTestId("edit-name-dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Nico/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit name" }));

    expect(screen.getByTestId("edit-name-dialog")).toBeTruthy();
  });
});
