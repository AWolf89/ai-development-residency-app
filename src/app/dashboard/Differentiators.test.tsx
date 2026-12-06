// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import Differentiators from "./Differentiators";
import type { Differentiator } from "@/lib/differentiators/types";

const generate = vi.hoisted(() => vi.fn());
const accept = vi.hoisted(() => vi.fn());
const reject = vi.hoisted(() => vi.fn());

// Mock the server-action module so the server/supabase import chain stays out of jsdom; the client
// region owns only dispatch + transitions, which is what this test exercises (actions are tested
// against their own flows elsewhere).
vi.mock("@/lib/differentiators/actions", () => ({
  generateDifferentiatorsAction: generate,
  acceptDifferentiatorAction: accept,
  rejectDifferentiatorAction: reject,
}));

beforeEach(() => {
  generate.mockReset();
  accept.mockReset();
  reject.mockReset();
});
afterEach(() => cleanup());

const KEPT: Differentiator = {
  text: "Cross-team delivery",
  evidence: [{ claimId: "c1", title: "Led the migration" }],
};

describe("Differentiators (build order 48)", () => {
  it("shows a placeholder and no Suggest button with no evidence and nothing accepted (AC3)", () => {
    render(
      <Differentiators
        initialAccepted={[]}
        initialRejected={[]}
        hasEvidence={false}
      />
    );
    expect(screen.getByRole("link", { name: "Add a record" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Suggest/ })).toBeNull();
  });

  it("renders accepted differentiators as tags with links to their evidence (AC1)", () => {
    render(
      <Differentiators
        initialAccepted={[KEPT]}
        initialRejected={[]}
        hasEvidence
      />
    );
    expect(screen.getByText("Cross-team delivery")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Led the migration" });
    expect(link.getAttribute("href")).toBe("/dashboard/decision-records/c1");
  });

  it("generates, then accepts a suggestion which becomes a kept tag (AC2)", async () => {
    generate.mockResolvedValue({
      ok: true,
      suggestions: [
        {
          id: "cross-team delivery",
          text: "Cross-team delivery",
          evidence: [{ claimId: "c1", title: "Led the migration" }],
        },
      ],
    });
    accept.mockResolvedValue({ ok: true });

    render(
      <Differentiators initialAccepted={[]} initialRejected={[]} hasEvidence />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Suggest differentiators" })
    );

    const acceptBtn = await screen.findByRole("button", { name: "Accept" });
    fireEvent.click(acceptBtn);

    await waitFor(() =>
      expect(accept).toHaveBeenCalledWith({
        text: "Cross-team delivery",
        evidence: [{ claimId: "c1", title: "Led the migration" }],
      })
    );
    // The accepted suggestion leaves review and shows as a kept tag.
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Accept" })).toBeNull()
    );
    expect(screen.getByText("Cross-team delivery")).toBeTruthy();
  });

  it("rejects a suggestion, which records it and removes it from review (AC4)", async () => {
    generate.mockResolvedValue({
      ok: true,
      suggestions: [
        {
          id: "generic leadership",
          text: "Generic leadership",
          evidence: [{ claimId: "c1", title: "Led the migration" }],
        },
      ],
    });
    reject.mockResolvedValue({ ok: true });

    render(
      <Differentiators initialAccepted={[]} initialRejected={[]} hasEvidence />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Suggest differentiators" })
    );
    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));

    await waitFor(() =>
      expect(reject).toHaveBeenCalledWith("Generic leadership")
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Reject" })).toBeNull()
    );
  });

  it("surfaces the thin-evidence message and never invents differentiators (AC3)", async () => {
    generate.mockResolvedValue({
      ok: false,
      kind: "thin_evidence",
      error: "Add a few more records first — there isn't enough evidence yet.",
    });

    render(
      <Differentiators initialAccepted={[]} initialRejected={[]} hasEvidence />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Suggest differentiators" })
    );

    expect(
      await screen.findByText(/Add a few more records first/)
    ).toBeTruthy();
  });
});
