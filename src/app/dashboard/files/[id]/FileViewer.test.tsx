// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import FileViewer from "./FileViewer";

const URL = "https://signed.example/object";

afterEach(() => cleanup());

describe("FileViewer (card build 45)", () => {
  it("renders an image inline with its name as alt text (AC2)", () => {
    render(<FileViewer fileName="screenshot.png" kind="image" url={URL} />);
    const img = screen.getByRole("img", { name: "screenshot.png" });
    expect(img).toBeTruthy();
    expect(img.getAttribute("src")).toBe(URL);
  });

  it("zooms in and resets an image (AC2)", () => {
    render(<FileViewer fileName="screenshot.png" kind="image" url={URL} />);
    expect(screen.getByText("100%")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("150%")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reset zoom" }));
    expect(screen.getByText("100%")).toBeTruthy();
  });

  it("does not zoom out below 100% (AC2)", () => {
    render(<FileViewer fileName="screenshot.png" kind="image" url={URL} />);
    expect(
      (screen.getByRole("button", { name: "Zoom out" }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
  });

  it("embeds a PDF with an open-in-new-tab fallback (AC3)", () => {
    render(<FileViewer fileName="report.pdf" kind="pdf" url={URL} />);
    const frame = screen.getByTitle("report.pdf");
    expect(frame).toBeTruthy();
    const openLink = screen.getByRole("link", { name: /open in a new tab/i });
    expect(openLink.getAttribute("href")).toBe(URL);
  });

  it("offers Open / download for a non-previewable type (AC4)", () => {
    render(<FileViewer fileName="notes.docx" kind="download" url={URL} />);
    expect(screen.queryByRole("img")).toBeNull();
    const link = screen.getByRole("link", { name: /open \/ download/i });
    expect(link.getAttribute("href")).toBe(URL);
  });
});
