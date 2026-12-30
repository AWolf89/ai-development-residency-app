import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Unit-test runner for the Career Evidence Agent.
//
// Scope note (CLAUDE.md rule 3 — Humble Object, rule 5 — 80% coverage gate):
// coverage is measured on PURE-LOGIC modules only, not on the thin boundary
// wrappers (Supabase clients, Server Actions) or React UI. Those are kept
// logic-free on purpose, so forcing a coverage number on them would only
// produce brittle tests. The `coverage.include` list below is the set the 80%
// floor applies to; add each new pure-logic module to it as it lands.
export default defineConfig({
  // React plugin so JSX/TSX in component tests compiles with the React 19 runtime.
  plugins: [react()],
  // Match the tsconfig `@/*` -> `src/*` path alias so runtime (value) imports across
  // modules resolve in tests, not just type-only imports (which are elided).
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    // Default is `node` for the pure-logic suites; component tests (`*.test.tsx`)
    // opt into jsdom per-file with a `// @vitest-environment jsdom` docblock.
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      reporter: ["text", "text-summary"],
      // vitest 5 counts every `include` glob in the report by default (the old
      // `all: true` option was removed), so uncovered included files still count.
      include: [
        "src/lib/**/validation.ts",
        "src/lib/files/mappers.ts",
        "src/lib/files/record.ts",
        "src/lib/files/preview.ts",
        // Multi-file upload batch planner — pure partition + summary (card 39, ADR-0034).
        // The dropzone component, the upload-evidence-file glue, and the Server Actions
        // are logic-free boundaries, exercised by RTL / left to live, like the others.
        "src/lib/files/batch.ts",
        "src/lib/decision-records/mappers.ts",
        "src/lib/decision-records/save.ts",
        "src/lib/target-roles/extract.ts",
        "src/lib/target-roles/matching.ts",
        "src/lib/target-roles/occupation.ts",
        "src/lib/target-roles/source.ts",
        "src/lib/target-roles/mappers.ts",
        "src/lib/target-roles/save.ts",
        "src/lib/target-roles/overview.ts",
        "src/lib/target-roles/presentation.ts",
        "src/lib/reference/types.ts",
        "src/lib/reference/framework.ts",
        "src/lib/reference/onet.ts",
        // AI foundation — pure modules only (the server-only gateway boundary in
        // client.ts/run.ts/log.ts/supabase-sink.ts is covered by tests/llm/ via tsx, not here).
        "src/lib/llm/config.ts",
        "src/lib/llm/untrusted.ts",
        "src/lib/llm/structured.ts",
        "src/lib/llm/prompts/career-chat.ts",
        // Evidence Search Pipeline — pure logic only (the embed/retrieve DB boundary in
        // llm/embed.ts and rag/retrieve.ts is covered by tests/rag/ via tsx, not here).
        "src/lib/rag/types.ts",
        "src/lib/rag/config.ts",
        "src/lib/rag/context.ts",
        "src/lib/rag/chunk.ts",
        // Gap Classification — pure logic only (the server-only classifier.ts boundary is
        // covered by tests/gap/ via tsx, not here).
        "src/lib/gap/types.ts",
        "src/lib/gap/classify.ts",
        "src/lib/gap/presentation.ts",
        "src/lib/llm/prompts/gap-classification.ts",
        // Evidence Investigation Agent — pure modal presentation helper (the server-only
        // orchestrator boundary is covered by tests/investigation/ via tsx; audit F6).
        "src/lib/investigation/presentation.ts",
        // Reasoning Interview — pure FSM core + prompts only (the server-only orchestrator
        // boundary in interview/orchestrator.ts is covered by tests/interview/ via tsx, not here).
        "src/lib/interview/types.ts",
        "src/lib/interview/machine.ts",
        "src/lib/llm/prompts/interview-question.ts",
        "src/lib/llm/prompts/interview-paraphrase.ts",
        // Claims / Evidence Profile — pure logic only (the RLS-scoped read in
        // claims/queries.ts is a logic-free Humble Object, exercised by tests/claims/ via tsx).
        "src/lib/claims/types.ts",
        "src/lib/claims/status.ts",
        "src/lib/claims/assemble.ts",
        "src/lib/claims/presentation.ts",
        "src/lib/claims/preview.ts",
        "src/lib/claims/export.ts",
        // Reviewer Agent Check — pure FSM core + grounding + prompt only (the server-only
        // orchestrator boundary in reviewer/orchestrator.ts is covered by tests/reviewer/ via tsx).
        "src/lib/reviewer/types.ts",
        "src/lib/reviewer/machine.ts",
        "src/lib/reviewer/grounding.ts",
        "src/lib/llm/prompts/reviewer-check.ts",
        // Learning Moment Capture — pure logic only (the Supabase repository boundary in
        // learning-moments/repository.ts is a logic-free Humble Object, like the others).
        "src/lib/learning-moments/types.ts",
        "src/lib/learning-moments/mappers.ts",
        "src/lib/learning-moments/save.ts",
        "src/lib/learning-moments/presentation.ts",
        // File Analysis & Tagging — pure core only (the server-only classifier.ts and
        // describe-image.ts boundaries, and the gateway vision path in llm/run.ts, are not here).
        "src/lib/file-analysis/types.ts",
        "src/lib/file-analysis/machine.ts",
        "src/lib/file-analysis/analyze.ts",
        "src/lib/file-analysis/candidates.ts",
        "src/lib/file-analysis/pass.ts",
        "src/lib/llm/prompts/file-analysis.ts",
        "src/lib/llm/prompts/image-description.ts",
        // Thin orchestration layer — pure FSM core + types only (the server-only orchestrator
        // boundary in orchestrator/orchestrator.ts is covered by tests/orchestrator/ via tsx, and
        // queries.ts/actions.ts are logic-free Humble Objects — ADR-0026).
        "src/lib/orchestrator/types.ts",
        "src/lib/orchestrator/machine.ts",
        // Project-scoped flow — pure OUTER per-file cursor over the inner FSM (card 59, ADR-0035).
        "src/lib/orchestrator/cursor.ts",
        // Project map on completion — pure signal scoping + gap-row assembly (card 62, ADR-0035).
        // The server query (project-map-queries.ts) and the panel are logic-free boundaries.
        "src/lib/flow/project-map.ts",
        // Career Summary — pure core + prompt only (the server-only generate.ts/actions.ts and
        // the RLS-scoped read in queries.ts are logic-free Humble Objects, like the others).
        "src/lib/career-summary/types.ts",
        "src/lib/career-summary/context.ts",
        "src/lib/career-summary/machine.ts",
        "src/lib/llm/prompts/career-summary.ts",
        // Idempotency guard — pure logic only (the Supabase store.ts is a
        // logic-free Humble Object, like the per-feature repositories; PenTest F-04).
        // server.ts carries the fallback decision + store wiring (tested with a fake
        // client); request-id.ts is the pure client id generator (F-04 follow-up).
        "src/lib/idempotency/types.ts",
        "src/lib/idempotency/guard.ts",
        "src/lib/idempotency/server.ts",
        "src/lib/idempotency/request-id.ts",
        // Top Demonstrated Skills — pure derive-on-read projection + URL builder (the file-tag
        // read in file-analysis/queries.ts is a logic-free Humble Object, exercised elsewhere).
        "src/lib/demonstrated-skills/types.ts",
        "src/lib/demonstrated-skills/derive.ts",
        "src/lib/demonstrated-skills/skill-filter-url.ts",
        "src/lib/demonstrated-skills/claim-skills.ts",
        // Interview-record competency attribution — pure skill selection + row mapping (ADR-0037,
        // AC6). The server-only boundary (decision-records/record-reference-tags.ts) runs the real
        // retrieval + Supabase writes and is a logic-free Humble Object, like the other boundaries.
        "src/lib/interview/skill-tagging.ts",
        // Differentiators — pure core + prompt only (the server-only generate.ts/actions.ts and
        // the RLS-scoped read in queries.ts are logic-free Humble Objects, like the others).
        "src/lib/differentiators/types.ts",
        "src/lib/differentiators/context.ts",
        "src/lib/differentiators/machine.ts",
        "src/lib/llm/prompts/differentiators.ts",
        // Dashboard mockup parity (build order 49/51/52) — pure derive-on-read projections and
        // presentation helpers only; the components are covered by RTL, and the target-role/
        // requirement reads are logic-free Humble Objects exercised elsewhere.
        "src/lib/target-roles/quick-list.ts",
        "src/lib/investigations/presentation.ts",
        "src/lib/auth/account.ts",
        // Signup-once display name + read-only identity (build order 40) — pure identity
        // helpers (validation, name resolution, header greeting) and the DI write command.
        // The Server Actions and the dialog/menu components are logic-free boundaries.
        "src/lib/profile/identity.ts",
        "src/lib/profile/save.ts",
        // Persisted project brief — pure FSM core, grounding, deterministic assembler, store/freshness
        // logic, builder, consumption helper, and prompt (card 37.1–37.6, ADR-0039). The server-only
        // boundary (brief/repository.ts) binds the real model call + Supabase store and is a
        // logic-free Humble Object, like the other repositories.
        "src/lib/brief/types.ts",
        "src/lib/brief/machine.ts",
        "src/lib/brief/validate.ts",
        "src/lib/brief/assemble.ts",
        "src/lib/brief/store.ts",
        "src/lib/brief/builder.ts",
        "src/lib/brief/context.ts",
        "src/lib/llm/prompts/brief-entry.ts",
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
