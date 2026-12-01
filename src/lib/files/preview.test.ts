import { describe, it, expect } from "vitest";
import { selectPreviewKind } from "./preview";

describe("selectPreviewKind", () => {
  it("renders PNG and JPEG images inline (AC2)", () => {
    expect(selectPreviewKind("image/png")).toBe("image");
    expect(selectPreviewKind("image/jpeg")).toBe("image");
  });

  it("renders a PDF inline (AC3)", () => {
    expect(selectPreviewKind("application/pdf")).toBe("pdf");
  });

  it("falls back to download for types a browser can't preview (AC4)", () => {
    expect(
      selectPreviewKind(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      )
    ).toBe("download");
    expect(selectPreviewKind("text/plain")).toBe("download");
    expect(selectPreviewKind("text/csv")).toBe("download");
    expect(selectPreviewKind("text/markdown")).toBe("download");
  });

  it("falls back to download for a missing or unknown mime type", () => {
    expect(selectPreviewKind(null)).toBe("download");
    expect(selectPreviewKind("")).toBe("download");
    expect(selectPreviewKind("application/octet-stream")).toBe("download");
  });

  it("normalises casing and a charset parameter before matching", () => {
    expect(selectPreviewKind("IMAGE/PNG")).toBe("image");
    expect(selectPreviewKind("application/pdf; charset=binary")).toBe("pdf");
    expect(selectPreviewKind("  image/jpeg  ")).toBe("image");
  });
});
