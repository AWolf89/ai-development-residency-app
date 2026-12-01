/**
 * Pure selection of how an uploaded file should be shown in the browser.
 *
 * Humble Object: no network, no framework — just a mime type in and a renderer
 * choice out, so every branch is unit-testable with canned values. The file
 * viewer (a thin React boundary) reads this to decide whether to render an
 * image with zoom, embed a PDF, or fall back to an Open / Download action for
 * types a browser can't display inline (docx, pptx, txt, csv, md).
 */

/** How the file-detail viewer should present a stored file. */
export type PreviewKind = "image" | "pdf" | "download";

const IMAGE_MIME_TYPES = new Set(["image/png", "image/jpeg"]);
const PDF_MIME_TYPE = "application/pdf";

/**
 * Pick the renderer for a stored file from its mime type. Unknown or missing
 * types fall back to "download" (a safe Open action) rather than a broken
 * inline preview. The mime type is normalised (trimmed, lower-cased, any
 * `; charset=...` parameter dropped) so stored values like "image/png" or
 * "application/pdf; charset=binary" resolve the same way.
 */
export function selectPreviewKind(mimeType: string | null): PreviewKind {
  const normalised = (mimeType ?? "").split(";")[0].trim().toLowerCase();

  if (IMAGE_MIME_TYPES.has(normalised)) {
    return "image";
  }
  if (normalised === PDF_MIME_TYPE) {
    return "pdf";
  }
  return "download";
}
