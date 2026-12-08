import { describe, it, expect } from "vitest";
import { MAX_FILE_NAME_LENGTH, MAX_FILE_BYTES } from "./validation";
import {
  planBatchUpload,
  summarizeBatchResults,
  type PickedFile,
  type UploadOutcome,
} from "./batch";

/**
 * Card 39 batch logic (PR-T1, critical path → 100%).
 *
 * `planBatchUpload` is the Humble-Object gate over a multi-file drop: it reuses the
 * tested `validateFileUpload` to split a picked list into accepted vs rejected,
 * preserving order, without touching the network. `summarizeBatchResults` folds the
 * per-file upload outcomes the component collects into a single human summary.
 */

function pick(partial: Partial<PickedFile>): PickedFile {
  return {
    name: partial.name ?? "report.pdf",
    type: partial.type ?? "application/pdf",
    size: partial.size ?? 1_000,
  };
}

describe("planBatchUpload (card 39, PR-T1)", () => {
  it("accepts every supported file, in the original order, with nothing rejected", () => {
    const plan = planBatchUpload([
      pick({ name: "a.pdf", type: "application/pdf" }),
      pick({ name: "b.png", type: "image/png" }),
      pick({ name: "c.csv", type: "" }), // csv inferred by extension
    ]);

    expect(plan.rejected).toEqual([]);
    expect(plan.accepted.map((f) => f.fileName)).toEqual([
      "a.pdf",
      "b.png",
      "c.csv",
    ]);
    // the csv's mime is normalised by inferMimeType even with an empty reported type
    expect(plan.accepted[2].mimeType).toBe("text/csv");
  });

  it("rejects an unsupported file but keeps the supported ones (order preserved)", () => {
    const plan = planBatchUpload([
      pick({ name: "ok1.pdf", type: "application/pdf" }),
      pick({ name: "virus.exe", type: "application/x-msdownload" }),
      pick({ name: "ok2.png", type: "image/png" }),
    ]);

    expect(plan.accepted.map((f) => f.fileName)).toEqual([
      "ok1.pdf",
      "ok2.png",
    ]);
    expect(plan.rejected).toHaveLength(1);
    expect(plan.rejected[0].fileName).toBe("virus.exe");
    expect(plan.rejected[0].error).toMatch(/type isn't supported/i);
  });

  it("rejects every file when none is a supported type", () => {
    const plan = planBatchUpload([
      pick({ name: "a.exe", type: "application/x-msdownload" }),
      pick({ name: "b.bin", type: "application/octet-stream" }),
    ]);

    expect(plan.accepted).toEqual([]);
    expect(plan.rejected.map((f) => f.fileName)).toEqual(["a.exe", "b.bin"]);
  });

  it("is a no-op on an empty list", () => {
    expect(planBatchUpload([])).toEqual({ accepted: [], rejected: [] });
  });

  it("rejects an over-size file and an over-long name while siblings are accepted", () => {
    const longName = "a".repeat(MAX_FILE_NAME_LENGTH) + ".pdf"; // > the cap
    const plan = planBatchUpload([
      pick({ name: "fine.pdf", type: "application/pdf", size: 1_000 }),
      pick({
        name: "huge.pdf",
        type: "application/pdf",
        size: MAX_FILE_BYTES + 1,
      }),
      pick({ name: longName, type: "application/pdf", size: 1_000 }),
    ]);

    expect(plan.accepted.map((f) => f.fileName)).toEqual(["fine.pdf"]);
    expect(plan.rejected.map((f) => f.fileName)).toEqual([
      "huge.pdf",
      longName,
    ]);
    expect(plan.rejected[0].error).toMatch(/too large/i);
    expect(plan.rejected[1].error).toMatch(/too long/i);
  });

  it("keeps duplicate file names and does not reorder them", () => {
    const plan = planBatchUpload([
      pick({ name: "dup.pdf", type: "application/pdf" }),
      pick({ name: "dup.pdf", type: "application/pdf" }),
    ]);

    expect(plan.rejected).toEqual([]);
    expect(plan.accepted.map((f) => f.fileName)).toEqual([
      "dup.pdf",
      "dup.pdf",
    ]);
  });
});

describe("summarizeBatchResults (card 39, PR-T1)", () => {
  const ok = (name: string): UploadOutcome => ({ fileName: name, ok: true });
  const fail = (name: string, error: string): UploadOutcome => ({
    fileName: name,
    ok: false,
    error,
  });

  it("reports all-succeeded", () => {
    const s = summarizeBatchResults([ok("a.pdf"), ok("b.png")]);
    expect(s.total).toBe(2);
    expect(s.succeeded).toBe(2);
    expect(s.failed).toBe(0);
    expect(s.failures).toEqual([]);
    expect(s.message).toMatch(/2 files uploaded/i);
  });

  it("uses the singular for a single uploaded file", () => {
    const s = summarizeBatchResults([ok("only.pdf")]);
    expect(s.message).toBe("1 file uploaded.");
  });

  it("reports all-failed and collects every failure message", () => {
    const s = summarizeBatchResults([
      fail("a.pdf", "network error"),
      fail("b.png", "storage full"),
    ]);
    expect(s.succeeded).toBe(0);
    expect(s.failed).toBe(2);
    expect(s.failures).toEqual([
      { fileName: "a.pdf", error: "network error" },
      { fileName: "b.png", error: "storage full" },
    ]);
    expect(s.message).toMatch(/no files uploaded/i);
  });

  it("reports a partial success with the surviving failures", () => {
    const s = summarizeBatchResults([
      ok("a.pdf"),
      fail("b.png", "network error"),
      ok("c.csv"),
    ]);
    expect(s.total).toBe(3);
    expect(s.succeeded).toBe(2);
    expect(s.failed).toBe(1);
    expect(s.failures).toEqual([{ fileName: "b.png", error: "network error" }]);
    expect(s.message).toMatch(/2 of 3 files uploaded/i);
  });

  it("is a no-op summary on an empty list", () => {
    const s = summarizeBatchResults([]);
    expect(s).toEqual({
      total: 0,
      succeeded: 0,
      failed: 0,
      failures: [],
      message: "No files to upload.",
    });
  });
});
