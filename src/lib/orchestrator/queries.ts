/**
 * The persisted shape of an orchestration run (ADR-0026). One row per flow, anchored to the
 * uploaded file, storing ONLY workflow position (status + per-step ledger + cursor) — never agent
 * data, so nothing is duplicated. The pure state is rebuilt from this row by `rehydrate`
 * (orchestrator.ts), the same durable-rehydration pattern as interview sessions (ADR-0014).
 */
import type {
  CoverageLedger,
  OrchestrationStatus,
  StepKey,
  StepLedger,
} from "./types";

export type OrchestrationRunRow = {
  id: string;
  user_id: string;
  /**
   * The uploaded file a single-file run is anchored to. Null for a project run (ADR-0035, card 58),
   * which is anchored by `project_id` and tracks its files in `coverage` instead.
   */
  file_id: string | null;
  /**
   * The project a project run is anchored to; also set mid-flow on a single-file run once the propose
   * step creates/links a project (seeds the interview step).
   */
  project_id: string | null;
  /** Links the interview sub-FSM session so its completion drives the interview step. */
  interview_session_id: string | null;
  status: OrchestrationStatus;
  /** The inner per-step ledger (jsonb). */
  steps: StepLedger;
  /** The outer per-file coverage ledger of a project run (jsonb); empty for a single-file run. */
  coverage: CoverageLedger;
  cursor: StepKey | null;
  failure_step: StepKey | null;
  created_at: string;
  updated_at: string;
};
