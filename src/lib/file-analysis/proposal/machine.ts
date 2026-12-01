/**
 * The Auto-propose finite-state machine (MVP 2 Phase 2) — a pure `reduce(state, event)` router
 * with no side effects. The orchestrator runs the model call, grounds the output, and performs
 * the deterministic project/record writes, then feeds each result back here as the next event.
 * All the safety properties live in this one module so they are auditable and unit-tested:
 *
 *   - HITL isolation (R1 §3.4, ADR-0013): `persisting` is reachable ONLY from
 *     `awaiting_proposal_review` on `approve`, so proposing a project + records and writing them
 *     can never share a step. `edit` and `reject` can never reach `persisting` (AC3).
 *   - Ask-don't-guess (AC4): an ambiguous file (the model returned questions, typically because
 *     no single project is clear) routes to `awaiting_clarification` instead of inventing one.
 *   - Loop bound (R1 §3.5, GF2): the `budgetReached` guard stops asking once the budget is spent;
 *     the budget is clamped to a hard cap so no configuration can exceed it, and a clear single
 *     project tightens it to one round. Questions whose provenance dimension was already asked are
 *     dropped, so a later round never re-asks what the user answered, and an explicit `draft_now`
 *     ends the loop immediately.
 *   - Circuit breaker + failure safety (R1 §3.5, AC5): consecutive `llm_failed` events trip the
 *     run to `paused` instead of retrying without end; a failure never persists anything.
 *
 * Deliberately mirrors `src/lib/file-analysis/machine.ts` so the two FSMs read identically.
 */
import type {
  ClarificationDimension,
  ProposalEvent,
  ProposalQuestion,
  ProposalState,
} from "./types";

/** Never ask more than this many clarification rounds, whatever the budget asks for. */
export const QUESTION_HARD_CAP = 5;
/** Default number of clarification rounds when the caller does not set one. */
export const DEFAULT_QUESTION_BUDGET = 3;
/**
 * A single clear/simple file needs far less clarifying (GF2, card #21): once the model reports a
 * clear single project, the effective budget drops to one round so a straightforward resume is not
 * marched through three. The hard cap is unchanged; this only tightens, never loosens.
 */
export const SIMPLE_FILE_QUESTION_BUDGET = 1;
/** Consecutive model failures that trip the circuit breaker. */
export const BREAKER_THRESHOLD = 3;

type Counters = Pick<
  ProposalState,
  "questionBudget" | "askedCount" | "failureCount" | "askedDimensions"
>;

/** Start a fresh proposal run in `proposing`, clamping the budget to [1, hard cap]. */
export function createProposal(opts: {
  fileId: string;
  questionBudget?: number;
}): ProposalState {
  const requested = opts.questionBudget ?? DEFAULT_QUESTION_BUDGET;
  const questionBudget = Math.min(
    QUESTION_HARD_CAP,
    Math.max(1, Math.floor(requested))
  );
  return {
    status: "proposing",
    fileId: opts.fileId,
    questionBudget,
    askedCount: 0,
    failureCount: 0,
    askedDimensions: [],
  };
}

/**
 * The budget actually in force for this pass. A clear single project (simple file) is capped to
 * one round; an ambiguous file keeps the configured budget (GF2). Never exceeds the configured
 * budget, so it can only tighten the loop.
 */
export function effectiveQuestionBudget(
  questionBudget: number,
  projectClear: boolean
): number {
  return projectClear
    ? Math.min(questionBudget, SIMPLE_FILE_QUESTION_BUDGET)
    : questionBudget;
}

/** True once as many clarification rounds have been asked as the given budget allows. */
export function budgetReached(state: {
  questionBudget: number;
  askedCount: number;
}): boolean {
  return state.askedCount >= state.questionBudget;
}

/**
 * The questions worth asking this round: drop any whose provenance dimension was already asked, so
 * the loop never re-asks what the user already answered (GF2, AC3). An unclassified question (no
 * dimension) is always kept — de-duplication only suppresses provable repeats.
 */
export function newQuestions(
  questions: ProposalQuestion[],
  askedDimensions: ClarificationDimension[]
): ProposalQuestion[] {
  return questions.filter(
    (q) => q.dimension === undefined || !askedDimensions.includes(q.dimension)
  );
}

/** Merge the dimensions just asked into the running set, without duplicates. */
function mergeDimensions(
  askedDimensions: ClarificationDimension[],
  questions: ProposalQuestion[]
): ClarificationDimension[] {
  const next = [...askedDimensions];
  for (const q of questions) {
    if (q.dimension !== undefined && !next.includes(q.dimension)) {
      next.push(q.dimension);
    }
  }
  return next;
}

/** A model failure during `proposing`: count it and trip the breaker at the cap. */
function onFailure(
  state: ProposalState,
  fileId: string,
  c: Counters
): ProposalState {
  const failureCount = c.failureCount + 1;
  if (failureCount >= BREAKER_THRESHOLD) {
    return {
      status: "paused",
      fileId,
      reason: "circuit_breaker",
      questionBudget: c.questionBudget,
      askedCount: c.askedCount,
      failureCount,
      askedDimensions: c.askedDimensions,
    };
  }
  return { ...state, failureCount };
}

/**
 * The pure transition function. Any (state, event) pair that is not an allowed transition
 * returns the same state object unchanged — invalid events are ignored, never thrown.
 */
export function reduce(
  state: ProposalState,
  event: ProposalEvent
): ProposalState {
  const fileId = state.fileId;
  const c: Counters = {
    questionBudget: state.questionBudget,
    askedCount: state.askedCount,
    failureCount: state.failureCount,
    askedDimensions: state.askedDimensions,
  };

  switch (state.status) {
    case "proposing":
      if (event.type === "proposed") {
        // Ask-don't-guess, but no more than needed (GF2):
        //  - a clear single project tightens the budget to one round (SIMPLE_FILE_QUESTION_BUDGET);
        //  - questions whose dimension was already asked are dropped so we never re-ask (AC3);
        //  - we only pause to ask when some genuinely new question remains AND budget is left.
        // Otherwise present whatever project and records survived grounding (either may be empty).
        const projectClear = event.projectClear ?? false;
        const budget = effectiveQuestionBudget(c.questionBudget, projectClear);
        const toAsk = newQuestions(event.questions, c.askedDimensions);
        if (
          toAsk.length > 0 &&
          !budgetReached({ questionBudget: budget, askedCount: c.askedCount })
        ) {
          return {
            status: "awaiting_clarification",
            fileId,
            project: event.project,
            records: event.records,
            questions: toAsk,
            questionBudget: c.questionBudget,
            askedCount: c.askedCount + 1,
            failureCount: 0, // a successful pass resets the breaker
            askedDimensions: mergeDimensions(c.askedDimensions, toAsk),
          };
        }
        return {
          status: "awaiting_proposal_review",
          fileId,
          project: event.project,
          records: event.records,
          questionBudget: c.questionBudget,
          askedCount: c.askedCount,
          failureCount: 0,
          askedDimensions: c.askedDimensions,
        };
      }
      if (event.type === "llm_failed") return onFailure(state, fileId, c);
      return state;

    case "awaiting_clarification":
      // The user answered → re-run the proposal with their answers (orchestrator holds them).
      if (event.type === "answers_submitted") {
        return { status: "proposing", fileId, ...c };
      }
      // The user declined to answer, or explicitly asked to draft now (GF2, AC2) → end the loop
      // and present the proposal we already have. `draft_now` is the explicit "no more questions"
      // intent; `skip_clarification` is "I won't answer these". Both go straight to review — a side
      // effect never shares this step (the write is still gated behind `approve`).
      if (event.type === "skip_clarification" || event.type === "draft_now") {
        return {
          status: "awaiting_proposal_review",
          fileId,
          project: state.project,
          records: state.records,
          ...c,
        };
      }
      return state;

    case "awaiting_proposal_review":
      // HITL gate: approve is the ONLY edge into `persisting` (AC3).
      if (event.type === "approve") {
        return {
          status: "persisting",
          fileId,
          project: state.project,
          records: state.records,
          ...c,
        };
      }
      // Edit adjusts the proposed project/records and re-enters the review gate (no write).
      if (event.type === "edit") {
        return {
          status: "awaiting_proposal_review",
          fileId,
          project: event.project,
          records: event.records,
          ...c,
        };
      }
      if (event.type === "reject")
        return { status: "complete", fileId, result: null, ...c };
      return state;

    case "persisting":
      if (event.type === "persisted")
        return { status: "complete", fileId, result: event.result, ...c };
      return state;

    case "paused":
      if (event.type === "resume") return { status: "proposing", fileId, ...c };
      return state;

    case "complete":
      return state; // terminal
  }
}
