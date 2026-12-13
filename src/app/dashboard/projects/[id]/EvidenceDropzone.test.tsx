// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import EvidenceDropzone from "./EvidenceDropzone";

/**
 * Card 39 (PR-T2): the multi-file dropzone is a thin affordance over the per-file
 * upload. It is given an `uploadFile` function (dependency injection), so these tests
 * drive it with a mock and never touch Storage, a Server Action, or Supabase — the
 * batch decisions (which files upload, order, partial failure) are what we assert.
 */

function makeFile(name: string, type: string, bytes = 1000): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

afterEach(() => cleanup());

describe("EvidenceDropzone (card 39, PR-T2)", () => {
  it("offers a browse control and a drop target", () => {
    const uploadFile = vi.fn().mockResolvedValue({ ok: true });
    render(<EvidenceDropzone projectId="p1" uploadFile={uploadFile} />);
    expect(screen.getByLabelText(/add files/i)).toBeTruthy();
    expect(screen.getByText(/drag & drop/i)).toBeTruthy();
  });

  it("uploads every supported file once, scoped to the project", async () => {
    const uploadFile = vi.fn().mockResolvedValue({ ok: true });
    render(<EvidenceDropzone projectId="p1" uploadFile={uploadFile} />);

    fireEvent.change(screen.getByLabelText(/add files/i), {
      target: {
        files: [
          makeFile("a.pdf", "application/pdf"),
          makeFile("b.png", "image/png"),
          makeFile("c.csv", "text/csv"),
        ],
      },
    });

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(3));
    expect(uploadFile).toHaveBeenCalledWith(
      expect.objectContaining({ name: "a.pdf" }),
      "p1"
    );
  });

  it("uploads the supported files and rejects an unsupported one without blocking them", async () => {
    const uploadFile = vi.fn().mockResolvedValue({ ok: true });
    render(<EvidenceDropzone projectId="p1" uploadFile={uploadFile} />);

    fireEvent.change(screen.getByLabelText(/add files/i), {
      target: {
        files: [
          makeFile("ok1.pdf", "application/pdf"),
          makeFile("virus.exe", "application/x-msdownload"),
          makeFile("ok2.png", "image/png"),
        ],
      },
    });

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
    const uploadedNames = uploadFile.mock.calls.map((c) => c[0].name);
    expect(uploadedNames).toEqual(["ok1.pdf", "ok2.png"]);
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toMatch(/virus\.exe/i)
    );
  });

  it("surfaces a partial failure while the other files still upload", async () => {
    const uploadFile = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, error: "network error" });
    render(<EvidenceDropzone projectId="p1" uploadFile={uploadFile} />);

    fireEvent.change(screen.getByLabelText(/add files/i), {
      target: {
        files: [
          makeFile("a.pdf", "application/pdf"),
          makeFile("b.png", "image/png"),
        ],
      },
    });

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toMatch(
        /1 of 2 files uploaded/i
      )
    );
  });

  it("does nothing when no files are selected", async () => {
    const uploadFile = vi.fn().mockResolvedValue({ ok: true });
    render(<EvidenceDropzone projectId="p1" uploadFile={uploadFile} />);
    fireEvent.change(screen.getByLabelText(/add files/i), {
      target: { files: [] },
    });
    // give any async handler a chance to run
    await Promise.resolve();
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("uploads files dropped on the drop target", async () => {
    const uploadFile = vi.fn().mockResolvedValue({ ok: true });
    render(<EvidenceDropzone projectId="p1" uploadFile={uploadFile} />);

    const zone = screen.getByText(/drag & drop/i).closest("div")!;
    fireEvent.drop(zone, {
      dataTransfer: { files: [makeFile("dropped.pdf", "application/pdf")] },
    });

    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    expect(uploadFile).toHaveBeenCalledWith(
      expect.objectContaining({ name: "dropped.pdf" }),
      "p1"
    );
  });
});
