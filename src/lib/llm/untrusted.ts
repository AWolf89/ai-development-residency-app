// Wraps text from users, documents, or the database so the model can tell data from
// instructions. This REDUCES prompt injection; it does not prevent it. Never give the model
// actions with side effects based on untrusted text without a human confirmation step.
export type UntrustedTag =
  | "context"
  | "user_input"
  | "document"
  | "new_document"
  | "existing_evidence"
  | "project_context"
  | "avoid";

export function wrapUntrusted(tag: UntrustedTag, text: string): string {
  // Defense-in-depth against prompt injection (PenTest F-05). Neutralize any
  // attempt by the untrusted text to forge THIS fence — both the closing and the
  // opening delimiter — tolerant of case and stray inner whitespace (e.g.
  // "</CONTEXT >" or "<context >"), which a strict XML parser would reject but a
  // language model may still read as a tag boundary. We insert a backslash after
  // "<" so the delimiter renders as literal text, not a boundary. Only the
  // wrapping tag's own delimiters are escaped, so sibling tags stay intact.
  //
  // This REDUCES, but does not eliminate, injection. Never give the model
  // side-effecting actions based on untrusted text without a human confirmation
  // (HITL) step.
  //
  // `tag` is a fixed internal literal (no regex metacharacters), so it is safe to
  // embed directly in the pattern.
  const safe = text.replace(
    new RegExp(`<(/?)\\s*${tag}(\\s*)>`, "gi"),
    (_match, slash: string, trailing: string) => `<\\${slash}${tag}${trailing}>`
  );
  return `<${tag}>\n${safe}\n</${tag}>`;
}
