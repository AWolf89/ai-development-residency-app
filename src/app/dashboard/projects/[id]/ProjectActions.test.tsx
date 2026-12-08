// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import ProjectActions from "./ProjectActions";

/**
 * Card 40 (PR-T4): after moving delete to the Edit route, the project detail header
 * must offer Edit but carry NO destructive delete control beside the everyday actions.
 * Router/actions are mocked so jsdom never pulls the server chain.
 */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => cleanup());

describe("ProjectActions header (card 40, PR-T4)", () => {
  it("renders an Edit control", () => {
    render(<ProjectActions projectId="p1" />);
    expect(screen.getByRole("link", { name: /edit/i })).toBeTruthy();
  });

  it("does NOT render a Delete project control", () => {
    render(<ProjectActions projectId="p1" />);
    expect(screen.queryByRole("button", { name: /delete/i })).toBeNull();
    expect(screen.queryByText(/delete project/i)).toBeNull();
  });
});
