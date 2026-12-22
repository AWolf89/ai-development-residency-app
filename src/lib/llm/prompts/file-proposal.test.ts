import { describe, it, expect } from "vitest";
import { fileProposal } from "./file-proposal";

describe("fileProposal prompt render", () => {
  it("always wraps the document text in a <document> block", () => {
    const out = fileProposal.render({ fileText: "resume text" });
    expect(out).toContain("<document>");
    expect(out).toContain("resume text");
    expect(out).not.toContain("<project_context>");
    expect(out).not.toContain("<user_input>");
  });

  it("includes the <project_context> block only when context is provided (card 36)", () => {
    const out = fileProposal.render({
      fileText: "resume text",
      projectContext: "Project: Peer Pods\n- Pilot: ran a pilot",
    });
    expect(out).toContain("<project_context>");
    expect(out).toContain("Peer Pods");
  });

  it("omits the block for empty/whitespace context", () => {
    const out = fileProposal.render({
      fileText: "resume text",
      projectContext: "   ",
    });
    expect(out).not.toContain("<project_context>");
  });

  it("renders prior answers and project context together", () => {
    const out = fileProposal.render({
      fileText: "resume text",
      projectContext: "Project: Peer Pods",
      priorAnswers: [{ question: "Which employer?", answer: "Acme" }],
    });
    expect(out).toContain("<project_context>");
    expect(out).toContain("<user_input>");
    expect(out).toContain("Acme");
  });

  it("bumped the prompt version for the project-context input (ADR-0038)", () => {
    expect(fileProposal.version).toBe("1.3.0");
  });
});
