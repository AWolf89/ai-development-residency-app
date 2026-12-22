import "server-only";
import { createClient } from "@/lib/supabase/server";
import { retriever } from "@/lib/rag/retrieve";
import { readFreshBriefSummary } from "@/lib/brief/repository";
import { runLLM, runStructured } from "@/lib/llm/run";
import { supabaseSink } from "@/lib/llm/supabase-sink";
import {
  interviewQuestion,
  type InterviewQuestionInput,
} from "@/lib/llm/prompts/interview-question";
import {
  interviewParaphrase,
  type InterviewParaphraseInput,
} from "@/lib/llm/prompts/interview-paraphrase";
import {
  answerClassify,
  type AnswerClassifyInput,
} from "@/lib/llm/prompts/answer-classify";
import {
  learningMomentDetect,
  type LearningMomentDetectInput,
} from "@/lib/llm/prompts/learning-moment-detect";
import { saveDecisionRecord } from "@/lib/decision-records/save";
import { indexDecisionRecordEvidence } from "@/lib/decision-records/index-evidence";
import { tagRecordWithFrameworkSkills } from "@/lib/decision-records/record-reference-tags";
import { createSupabaseDecisionRecordRepository } from "@/lib/decision-records/repository";
import { saveLearningMoment } from "@/lib/learning-moments/save";
import { createSupabaseLearningMomentRepository } from "@/lib/learning-moments/repository";
import {
  createInterview,
  createTimelineInterview,
  reduce,
  QUESTION_HARD_CAP,
} from "./machine";
import { draftTimeline, timelineSchema } from "./timeline";
import {
  cdmDraftSchema,
  answerClassificationSchema,
  learningMomentDetectionSchema,
  groundLearningMoment,
} from "./types";
import type {
  AnswerClassification,
  CdmDraft,
  GroundingCitation,
  InterviewState,
  LearningMomentDraft,
} from "./types";
import type { DuplicateCandidate } from "@/lib/dedupe/types";
import type { Timeline, TimelineFile } from "./timeline";
import type { InterviewSessionRow, InterviewTurnRow } from "./queries";

/**
 * The Reasoning Interview orchestrator (ADR-0013) — the `server-only` boundary that drives the
 * pure FSM (machine.ts). It performs the side effects the router must never contain (retrieval,
 * model calls, persistence, the decision-record save) and feeds each result back as the next
 * event. All dependencies are injected so the whole flow is tested with fakes (tests/interview/)
 * — no network, no database. One model path: reuses runLLM/runStructured + supabaseSink.
 *
 * The HITL invariant is enforced structurally by the FSM: `saving` is reachable only from
 * `awaiting_confirmation` on `accept`, so the save in the `saving` branch below can never run in
 * the same step as a paraphrase. The tsx boundary test asserts a record is written only after
 * accept, never during paraphrase.
 */

/** A domain error for the interview boundary (command/query separation: mutations throw). */
export class InterviewError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InterviewError";
  }
}

/** Validate a user-corrected timeline at the boundary before persisting it (ADR-0021). */
function answerTimelineOrThrow(timeline: Timeline): Timeline {
  const parsed = timelineSchema.safeParse(timeline);
  if (!parsed.success) {
    throw new InterviewError(`invalid timeline: ${parsed.error.message}`);
  }
  return parsed.data;
}

// --- Persistence port (Humble Object): the exact Supabase surface the orchestrator uses. ---

export type NewSessionRow = {
  user_id: string;
  title: string;
  target_role_id: string | null;
  project_id: string | null;
  timeline: Timeline | null;
  status: "active" | "paused" | "complete";
  question_budget: number;
  asked_count: number;
};
export type SessionPatch = Partial<
  Pick<InterviewSessionRow, "status" | "asked_count" | "title" | "timeline">
>;
export type NewTurnRow = {
  session_id: string;
  user_id: string;
  question_text: string;
  grounding_citation: GroundingCitation | null;
  status: InterviewTurnRow["status"];
};
export type TurnPatch = Partial<
  Pick<
    InterviewTurnRow,
    | "question_text"
    | "answer_text"
    | "paraphrase"
    | "status"
    | "decision_record_id"
    | "learning_moment_draft"
    | "learning_moment_id"
  >
>;

export interface InterviewRepository {
  createSession(row: NewSessionRow): Promise<{ id: string }>;
  updateSession(id: string, patch: SessionPatch): Promise<void>;
  getSession(id: string): Promise<InterviewSessionRow | null>;
  getTurns(sessionId: string): Promise<InterviewTurnRow[]>;
  getTurn(id: string): Promise<InterviewTurnRow | null>;
  createTurn(row: NewTurnRow): Promise<{ id: string }>;
  updateTurn(id: string, patch: TurnPatch): Promise<void>;
}

/** The capabilities the orchestrator depends on — all injectable for tests. */
export type InterviewDeps = {
  retrieveEvidence: (question: string) => Promise<{
    found: boolean;
    context: string;
    sources: GroundingCitation[];
  }>;
  generateQuestion: (input: InterviewQuestionInput) => Promise<string>;
  /**
   * Load the project's persisted brief summary to narrow questions (card 37.5, ADR-0039). OPTIONAL
   * and best-effort: when absent (or it returns null / throws), the interview asks exactly as before
   * — the brief only ever suppresses already-answered questions, never changes the flow.
   */
  loadProjectBrief?: (projectId: string) => Promise<string | null>;
  /** Classify an answer as events vs conclusion to drive the redirect (ADR-0021). */
  classifyAnswer: (input: AnswerClassifyInput) => Promise<AnswerClassification>;
  paraphrase: (input: InterviewParaphraseInput) => Promise<CdmDraft>;
  /** Detect a learning moment in an answer (ADR-0025); null when there is no signal (AC4). */
  detectLearningMoment: (
    input: LearningMomentDetectInput
  ) => Promise<LearningMomentDraft | null>;
  /** The user's files for a project, used to draft the timeline (ADR-0021). */
  listProjectFiles: (projectId: string) => Promise<TimelineFile[]>;
  /**
   * Find existing claims that look like this draft (GF5, ADR-0029). Best-effort and OPTIONAL:
   * when absent (or it returns none), the interview saves exactly as before — no dedupe gate.
   * `excludeRecordId` drops the draft's own backing record on a resave.
   */
  findDuplicates?: (args: {
    draft: CdmDraft;
    excludeRecordId: string | null;
  }) => Promise<DuplicateCandidate[]>;
  saveRecord: (args: {
    userId: string;
    draft: CdmDraft;
  }) => Promise<{ recordId: string }>;
  /** Save an accepted learning moment, linked to its project + interview (ADR-0025). */
  saveLearningMoment: (args: {
    userId: string;
    draft: LearningMomentDraft;
    projectId: string | null;
    interviewSessionId: string;
  }) => Promise<{ recordId: string }>;
  repo: InterviewRepository;
};

export type InterviewRunResult = {
  sessionId: string;
  state: InterviewState;
};

// Working context carried through one request as the machine advances.
type RunCtx = {
  sessionId: string;
  userId: string;
  topic: string;
  // The project whose files seed the timeline (ADR-0021), or null for the non-timeline flow.
  projectId: string | null;
  // The user-confirmed timeline the questions anchor to (ADR-0021), or null.
  timeline: Timeline | null;
  // The persisted project brief summary (card 37.5, ADR-0039), or null when there is none. Resolved
  // once per run and fed to every question so already-established facts are not re-asked.
  projectBrief: string | null;
  previousQuestions: string[];
  currentTurnId: string | null;
};

/** Best-effort load of the project's brief summary; never throws (any failure → null). */
async function loadBriefSummary(
  deps: InterviewDeps,
  projectId: string | null
): Promise<string | null> {
  if (!projectId || !deps.loadProjectBrief) return null;
  try {
    return await deps.loadProjectBrief(projectId);
  } catch (err) {
    console.error("interview brief load failed; asking without it", err);
    return null;
  }
}

/** Pick the timeline decision point to anchor the next question to (round-robin by progress). */
function decisionPointFor(
  timeline: Timeline | null,
  askedCount: number
): { label: string; date: string | null } | null {
  if (!timeline || timeline.length === 0) return null;
  const entry = timeline[askedCount % timeline.length];
  return { label: entry.label, date: entry.date };
}

// A loop larger than this cannot happen under the budget + breaker; it is the R3/R1 force-stop.
const MAX_STEPS = QUESTION_HARD_CAP * 5;

const sessionStatusFor = (
  state: InterviewState
): "active" | "paused" | "complete" =>
  state.status === "complete"
    ? "complete"
    : state.status === "paused"
      ? "paused"
      : "active";

/** Rebuild the FSM state from the persisted session + its turns (ADR-0014 rehydration). */
function rehydrate(
  session: InterviewSessionRow,
  turns: InterviewTurnRow[]
): { state: InterviewState; currentTurnId: string | null } {
  const base = {
    questionBudget: session.question_budget,
    askedCount: session.asked_count,
    failureCount: 0,
  };
  if (session.status === "complete") {
    return { state: { status: "complete", ...base }, currentTurnId: null };
  }
  if (session.status === "paused") {
    return {
      state: { status: "paused", reason: "user", ...base },
      currentTurnId: null,
    };
  }
  // Timeline phase (ADR-0021): a timeline interview with no confirmed timeline and no turns is
  // still in draft/correct — re-enter drafting_timeline so the draft is rebuilt from the files.
  if (session.project_id && !session.timeline && turns.length === 0) {
    return {
      state: { status: "drafting_timeline", ...base },
      currentTurnId: null,
    };
  }
  const latest = turns.length > 0 ? turns[turns.length - 1] : null;
  if (!latest) {
    return { state: { status: "asking", ...base }, currentTurnId: null };
  }
  const question = {
    text: latest.question_text,
    citation: latest.grounding_citation,
  };
  if (latest.status === "asked") {
    return {
      state: { status: "awaiting_answer", question, ...base },
      currentTurnId: latest.id,
    };
  }
  if (latest.status === "answered" && latest.paraphrase) {
    return {
      state: {
        status: "awaiting_confirmation",
        question,
        answer: latest.answer_text ?? "",
        draft: latest.paraphrase,
        learningMoment: latest.learning_moment_draft ?? null,
        ...base,
      },
      currentTurnId: latest.id,
    };
  }
  // Record saved, a learning moment was detected, and it hasn't been resolved yet: re-enter the
  // second HITL gate for that turn (ADR-0025).
  if (
    latest.status === "saved" &&
    latest.learning_moment_draft &&
    !latest.learning_moment_id
  ) {
    return {
      state: {
        status: "awaiting_learning_moment",
        learningMoment: latest.learning_moment_draft,
        ...base,
      },
      currentTurnId: latest.id,
    };
  }
  // saved / skipped (or answered-without-draft): ready for the next question.
  return { state: { status: "asking", ...base }, currentTurnId: null };
}

async function load(
  deps: InterviewDeps,
  sessionId: string,
  userId: string
): Promise<{ state: InterviewState; ctx: RunCtx; turns: InterviewTurnRow[] }> {
  const session = await deps.repo.getSession(sessionId);
  if (!session) throw new InterviewError("interview session not found");
  const turns = await deps.repo.getTurns(sessionId);
  const { state, currentTurnId } = rehydrate(session, turns);
  const projectBrief = await loadBriefSummary(deps, session.project_id);
  return {
    state,
    ctx: {
      sessionId,
      userId,
      topic: session.title,
      projectId: session.project_id,
      timeline: session.timeline,
      projectBrief,
      previousQuestions: turns.map((t) => t.question_text),
      currentTurnId,
    },
    turns,
  };
}

/**
 * If an answer was captured but never turned into a draft — the circuit breaker tripped during
 * paraphrasing, so the session was paused with the turn left `answered` and no paraphrase — rebuild
 * the `paraphrasing` state for that turn so resume re-attempts it instead of stranding the answer.
 * Returns null when there is nothing to recover (the normal resume path then applies).
 */
function pendingParaphrase(
  state: InterviewState,
  turns: InterviewTurnRow[],
  ctx: RunCtx
): InterviewState | null {
  if (state.status !== "paused") return null;
  const latest = turns.length > 0 ? turns[turns.length - 1] : null;
  if (
    !latest ||
    latest.status !== "answered" ||
    !latest.answer_text ||
    latest.paraphrase
  ) {
    return null;
  }
  ctx.currentTurnId = latest.id;
  return {
    status: "paraphrasing",
    question: {
      text: latest.question_text,
      citation: latest.grounding_citation,
    },
    answer: latest.answer_text,
    questionBudget: state.questionBudget,
    askedCount: state.askedCount,
    failureCount: 0,
  };
}

async function persistSession(
  deps: InterviewDeps,
  ctx: RunCtx,
  state: InterviewState
): Promise<void> {
  await deps.repo.updateSession(ctx.sessionId, {
    status: sessionStatusFor(state),
    asked_count: state.askedCount,
  });
}

/**
 * Advance the machine through its "working" states (planning / asking / paraphrasing / saving),
 * performing the side effect each one needs and feeding the result back, until it reaches a
 * state that waits for the user (awaiting_answer / awaiting_confirmation / paused / complete).
 */
async function advance(
  deps: InterviewDeps,
  ctx: RunCtx,
  initial: InterviewState
): Promise<InterviewState> {
  let state = initial;
  for (let steps = 0; steps < MAX_STEPS; steps++) {
    if (state.status === "drafting_timeline") {
      // Draft the project timeline from the user's files (ADR-0021) and hand it to the user to
      // correct. No model call and no budget here — pure logic over the project's file metadata.
      const files = ctx.projectId
        ? await deps.listProjectFiles(ctx.projectId)
        : [];
      state = reduce(state, {
        type: "timeline_drafted",
        timeline: draftTimeline(files),
      });
      continue;
    }
    if (state.status === "planning") {
      state = reduce(state, { type: "plan_ready" });
      continue;
    }
    if (state.status === "asking") {
      try {
        // Anchor the question to a timeline decision point when there is one (ADR-0021), and
        // ground retrieval on that point's label so the snippet matches the moment being probed.
        const point = decisionPointFor(ctx.timeline, state.askedCount);
        const evidence = await deps.retrieveEvidence(point?.label ?? ctx.topic);
        const citation = evidence.found ? (evidence.sources[0] ?? null) : null;
        const text = await deps.generateQuestion({
          topic: ctx.topic,
          evidenceContext: evidence.found ? evidence.context : null,
          previousQuestions: ctx.previousQuestions,
          decisionPoint: point,
          projectBrief: ctx.projectBrief,
        });
        const next = reduce(state, {
          type: "question_ready",
          question: { text, citation },
        });
        if (next.status === "awaiting_answer") {
          const { id } = await deps.repo.createTurn({
            session_id: ctx.sessionId,
            user_id: ctx.userId,
            question_text: text,
            grounding_citation: citation,
            status: "asked",
          });
          ctx.currentTurnId = id;
          ctx.previousQuestions.push(text);
        }
        state = next;
      } catch {
        state = reduce(state, { type: "llm_failed" });
      }
      continue;
    }
    if (state.status === "paraphrasing") {
      try {
        // Guide back from a conclusion (ADR-0021): if the answer skips the events, re-ask the
        // same question with a redirect instead of paraphrasing — budget-neutral in the FSM.
        const decision = await deps.classifyAnswer({
          question: state.question.text,
          answer: state.answer,
        });
        if (decision.kind === "conclusion" && decision.redirect) {
          const next = reduce(state, {
            type: "needs_redirect",
            hint: decision.redirect,
          });
          // Re-open the turn and replace its text with the guide-back question, so the UI shows
          // the redirect and a reload resumes there (rehydrate → awaiting_answer, no budget spent).
          if (ctx.currentTurnId) {
            await deps.repo.updateTurn(ctx.currentTurnId, {
              question_text: decision.redirect,
              status: "asked",
            });
          }
          state = next;
          continue;
        }
        const draft = await deps.paraphrase({
          question: state.question.text,
          answer: state.answer,
          evidenceContext: null,
        });
        // Detect a learning moment in the same answer (ADR-0025). Best-effort: a detection
        // failure yields no proposal (the decision record is the primary artifact), so it
        // never fails the interview or trips the breaker.
        let learningMoment: LearningMomentDraft | null = null;
        try {
          learningMoment = await deps.detectLearningMoment({
            question: state.question.text,
            answer: state.answer,
          });
        } catch {
          learningMoment = null;
        }
        const next = reduce(state, {
          type: "paraphrase_ready",
          draft,
          learningMoment,
        });
        if (next.status === "awaiting_confirmation" && ctx.currentTurnId) {
          await deps.repo.updateTurn(ctx.currentTurnId, {
            answer_text: state.answer,
            paraphrase: draft,
            learning_moment_draft: learningMoment,
            status: "answered",
          });
        }
        state = next;
      } catch {
        state = reduce(state, { type: "llm_failed" });
      }
      continue;
    }
    if (state.status === "checking_duplicate") {
      // Dedupe check (GF5, ADR-0029). Best-effort: no detector wired, or a detection failure,
      // means "no duplicates" — the save proceeds exactly as before. The write never happens
      // here; this state only retrieves and routes.
      let candidates: DuplicateCandidate[] = [];
      if (deps.findDuplicates) {
        try {
          candidates = await deps.findDuplicates({
            draft: state.draft,
            excludeRecordId: null,
          });
        } catch (err) {
          console.error("duplicate check failed for interview draft", err);
          candidates = [];
        }
      }
      state =
        candidates.length > 0
          ? reduce(state, { type: "duplicates_found", candidates })
          : reduce(state, { type: "no_duplicates" });
      continue;
    }
    if (state.status === "linking") {
      // Link to an existing claim (GF5): stamp the turn with the chosen record id and create NO
      // new record. Idempotent (CLAUDE.md rule 7): skip if the turn already carries a record id.
      const existing = ctx.currentTurnId
        ? await deps.repo.getTurn(ctx.currentTurnId)
        : null;
      if (ctx.currentTurnId && !existing?.decision_record_id) {
        await deps.repo.updateTurn(ctx.currentTurnId, {
          decision_record_id: state.recordId,
          status: "saved",
        });
      }
      state = reduce(state, { type: "saved" });
      continue;
    }
    if (state.status === "saving") {
      // Idempotency (CLAUDE.md rule 7): never create a second decision record for a turn that
      // already has one. Covers a retry after a partial failure and a repeat/late accept whose
      // first save already completed — we adopt the existing record instead of saving again.
      const existing = ctx.currentTurnId
        ? await deps.repo.getTurn(ctx.currentTurnId)
        : null;
      if (existing?.decision_record_id) {
        state = reduce(state, { type: "saved" });
        continue;
      }
      const { recordId } = await deps.saveRecord({
        userId: ctx.userId,
        draft: state.draft,
      });
      if (ctx.currentTurnId) {
        await deps.repo.updateTurn(ctx.currentTurnId, {
          decision_record_id: recordId,
          status: "saved",
        });
      }
      state = reduce(state, { type: "saved" });
      continue;
    }
    if (state.status === "saving_learning_moment") {
      // The second HITL save (ADR-0025). Idempotency (CLAUDE.md rule 7): skip if the turn is
      // already stamped with a learning_moment_id, so a retry or a late re-accept never saves a
      // second moment. Linked to the project + this interview; RLS scopes the write (AC5).
      const existing = ctx.currentTurnId
        ? await deps.repo.getTurn(ctx.currentTurnId)
        : null;
      if (existing?.learning_moment_id) {
        state = reduce(state, { type: "saved" });
        continue;
      }
      const { recordId } = await deps.saveLearningMoment({
        userId: ctx.userId,
        draft: state.learningMoment,
        projectId: ctx.projectId,
        interviewSessionId: ctx.sessionId,
      });
      if (ctx.currentTurnId) {
        await deps.repo.updateTurn(ctx.currentTurnId, {
          learning_moment_id: recordId,
        });
      }
      state = reduce(state, { type: "saved" });
      continue;
    }
    // A waiting state: persist and return.
    await persistSession(deps, ctx, state);
    return state;
  }
  // Force-stop (should be unreachable under the budget + breaker): pause defensively.
  const stopped: InterviewState = {
    status: "paused",
    reason: "circuit_breaker",
    questionBudget: state.questionBudget,
    askedCount: state.askedCount,
    failureCount: state.failureCount,
  };
  await persistSession(deps, ctx, stopped);
  return stopped;
}

// --- Public operations the Server Actions call (one per user action). ---

export async function startInterview(
  deps: InterviewDeps,
  params: {
    userId: string;
    title: string;
    targetRoleId?: string | null;
    questionBudget?: number;
  }
): Promise<InterviewRunResult> {
  const fresh = createInterview({ questionBudget: params.questionBudget });
  const { id: sessionId } = await deps.repo.createSession({
    user_id: params.userId,
    title: params.title,
    target_role_id: params.targetRoleId ?? null,
    project_id: null,
    timeline: null,
    status: "active",
    question_budget: fresh.questionBudget,
    asked_count: 0,
  });
  const ctx: RunCtx = {
    sessionId,
    userId: params.userId,
    topic: params.title,
    projectId: null,
    timeline: null,
    projectBrief: null, // the untargeted Reasoning Interview is not project-anchored
    previousQuestions: [],
    currentTurnId: null,
  };
  const state = await advance(deps, ctx, fresh);
  return { sessionId, state };
}

/**
 * Start a timeline-anchored Decision-Point Interview (ADR-0021). Creates the session bound to a
 * project, drafts the timeline from that project's files, and returns in `awaiting_timeline` for
 * the user to correct before any question is asked. No record is ever written here.
 */
export async function startTimelineInterview(
  deps: InterviewDeps,
  params: {
    userId: string;
    title: string;
    projectId: string;
    targetRoleId?: string | null;
    questionBudget?: number;
  }
): Promise<InterviewRunResult> {
  const fresh = createTimelineInterview({
    questionBudget: params.questionBudget,
  });
  const { id: sessionId } = await deps.repo.createSession({
    user_id: params.userId,
    title: params.title,
    target_role_id: params.targetRoleId ?? null,
    project_id: params.projectId,
    timeline: null,
    status: "active",
    question_budget: fresh.questionBudget,
    asked_count: 0,
  });
  const ctx: RunCtx = {
    sessionId,
    userId: params.userId,
    topic: params.title,
    projectId: params.projectId,
    timeline: null,
    projectBrief: await loadBriefSummary(deps, params.projectId),
    previousQuestions: [],
    currentTurnId: null,
  };
  const state = await advance(deps, ctx, fresh);
  return { sessionId, state };
}

/**
 * Confirm the user-corrected timeline (ADR-0021) and start the question loop. Persists the
 * corrected timeline on the session so the loop anchors to it and it survives pause/resume,
 * then advances from `awaiting_timeline` into `asking`. Ignored unless awaiting a timeline.
 */
export async function confirmTimeline(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string; timeline: Timeline }
): Promise<InterviewRunResult> {
  const { state, ctx } = await load(deps, params.sessionId, params.userId);
  // The loaded state is drafting_timeline or awaiting_timeline (rehydrate collapses an
  // unconfirmed timeline session to drafting_timeline). Anything else means already confirmed.
  if (
    state.status !== "drafting_timeline" &&
    state.status !== "awaiting_timeline"
  ) {
    return { sessionId: params.sessionId, state };
  }
  // Validate the corrected timeline at the boundary before it is persisted (R3 schema).
  const timeline = answerTimelineOrThrow(params.timeline);
  await deps.repo.updateSession(params.sessionId, { timeline });
  ctx.timeline = timeline;
  // Confirm from awaiting_timeline (carrying the corrected timeline) and start the question loop.
  const awaiting: InterviewState = {
    status: "awaiting_timeline",
    timeline,
    questionBudget: state.questionBudget,
    askedCount: state.askedCount,
    failureCount: state.failureCount,
  };
  const final = await advance(
    deps,
    ctx,
    reduce(awaiting, { type: "timeline_confirmed" })
  );
  return { sessionId: params.sessionId, state: final };
}

export async function submitAnswer(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string; answer: string }
): Promise<InterviewRunResult> {
  const { state, ctx } = await load(deps, params.sessionId, params.userId);
  const next = reduce(state, {
    type: "answer_submitted",
    answer: params.answer,
  });
  if (next.status === "paraphrasing" && ctx.currentTurnId) {
    // Persist the answer immediately so it is not lost if paraphrasing then fails.
    await deps.repo.updateTurn(ctx.currentTurnId, {
      answer_text: params.answer,
      status: "answered",
    });
  } else if (next.status !== "paraphrasing" && ctx.currentTurnId) {
    // Empty answer → skip: mark the turn skipped before moving on.
    await deps.repo.updateTurn(ctx.currentTurnId, { status: "skipped" });
  }
  const final = await advance(deps, ctx, next);
  return { sessionId: params.sessionId, state: final };
}

export async function skipQuestion(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string }
): Promise<InterviewRunResult> {
  const { state, ctx } = await load(deps, params.sessionId, params.userId);
  if (state.status === "awaiting_answer" && ctx.currentTurnId) {
    await deps.repo.updateTurn(ctx.currentTurnId, { status: "skipped" });
  }
  const final = await advance(
    deps,
    ctx,
    reduce(state, { type: "answer_skipped" })
  );
  return { sessionId: params.sessionId, state: final };
}

export async function acceptDraft(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string }
): Promise<InterviewRunResult> {
  const { state, ctx } = await load(deps, params.sessionId, params.userId);
  const final = await advance(deps, ctx, reduce(state, { type: "accept" }));
  return { sessionId: params.sessionId, state: final };
}

/**
 * Link this answer to an EXISTING claim instead of saving a new record (GF5, ADR-0029). The user
 * saw the near-duplicate and chose it, so from `awaiting_confirmation` we enter the dedupe gate
 * and dispatch `link_existing` — the only edge into `linking`, where the orchestrator stamps the
 * turn with the chosen record id and creates no new fragment. A no-op in any other state.
 */
export async function linkToExisting(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string; recordId: string }
): Promise<InterviewRunResult> {
  const { state, ctx } = await load(deps, params.sessionId, params.userId);
  if (state.status !== "awaiting_confirmation") {
    return { sessionId: params.sessionId, state };
  }
  // Reconstruct the (prompt-only) dedupe gate from the confirmed draft, then dispatch the user's
  // link choice so the write is reached only through the FSM's link_existing edge.
  const gate: InterviewState = {
    status: "awaiting_dedupe_decision",
    question: state.question,
    answer: state.answer,
    draft: state.draft,
    learningMoment: state.learningMoment,
    candidates: [
      { recordId: params.recordId, title: "", similarity: 0, score: 0 },
    ],
    questionBudget: state.questionBudget,
    askedCount: state.askedCount,
    failureCount: state.failureCount,
  };
  const final = await advance(
    deps,
    ctx,
    reduce(gate, { type: "link_existing", recordId: params.recordId })
  );
  return { sessionId: params.sessionId, state: final };
}

export async function editDraft(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string }
): Promise<InterviewRunResult> {
  const { state, ctx } = await load(deps, params.sessionId, params.userId);
  const next = reduce(state, { type: "edit" });
  if (next.status === "awaiting_answer" && ctx.currentTurnId) {
    // Re-open the turn for a fresh answer (same question, no re-count).
    await deps.repo.updateTurn(ctx.currentTurnId, { status: "asked" });
  }
  await persistSession(deps, ctx, next);
  return { sessionId: params.sessionId, state: next };
}

export async function rejectDraft(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string }
): Promise<InterviewRunResult> {
  const { state, ctx } = await load(deps, params.sessionId, params.userId);
  const final = await advance(deps, ctx, reduce(state, { type: "reject" }));
  return { sessionId: params.sessionId, state: final };
}

/**
 * Accept the proposed learning moment (ADR-0025): the ONLY control that saves it. Dispatches
 * `accept`, which from `awaiting_learning_moment` moves to `saving_learning_moment`, where the
 * orchestrator performs the save. A no-op in any other state.
 */
export async function acceptLearningMoment(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string }
): Promise<InterviewRunResult> {
  const { state, ctx } = await load(deps, params.sessionId, params.userId);
  const final = await advance(deps, ctx, reduce(state, { type: "accept" }));
  return { sessionId: params.sessionId, state: final };
}

/** Dismiss the proposed learning moment (ADR-0025): nothing is saved, the loop continues. */
export async function rejectLearningMoment(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string }
): Promise<InterviewRunResult> {
  const { state, ctx } = await load(deps, params.sessionId, params.userId);
  const final = await advance(deps, ctx, reduce(state, { type: "reject" }));
  return { sessionId: params.sessionId, state: final };
}

export async function pauseInterview(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string }
): Promise<InterviewRunResult> {
  const { state, ctx } = await load(deps, params.sessionId, params.userId);
  const next = reduce(state, { type: "pause" });
  await persistSession(deps, ctx, next);
  return { sessionId: params.sessionId, state: next };
}

export async function resumeInterview(
  deps: InterviewDeps,
  params: { sessionId: string; userId: string }
): Promise<InterviewRunResult> {
  const { state, ctx, turns } = await load(
    deps,
    params.sessionId,
    params.userId
  );
  // Recover an answer captured but not yet paraphrased (breaker tripped mid-paraphrase), else
  // resume normally — ask the next question (or complete).
  const start =
    pendingParaphrase(state, turns, ctx) ?? reduce(state, { type: "resume" });
  const final = await advance(deps, ctx, start);
  return { sessionId: params.sessionId, state: final };
}

// --- Production dependencies (one model path; RLS-scoped Supabase under the caller). ---

function supabaseInterviewRepository(
  supabase: Awaited<ReturnType<typeof createClient>>
): InterviewRepository {
  return {
    async createSession(row) {
      const { data, error } = await supabase
        .from("interview_sessions")
        .insert(row)
        .select("id")
        .single();
      if (error) throw new InterviewError(error.message);
      return { id: data.id as string };
    },
    async updateSession(id, patch) {
      const { error } = await supabase
        .from("interview_sessions")
        .update(patch)
        .eq("id", id);
      if (error) throw new InterviewError(error.message);
    },
    async getSession(id) {
      const { data } = await supabase
        .from("interview_sessions")
        .select(
          "id, user_id, title, target_role_id, project_id, timeline, status, question_budget, asked_count, created_at, updated_at"
        )
        .eq("id", id)
        .maybeSingle();
      return (data as InterviewSessionRow | null) ?? null;
    },
    async getTurns(sessionId) {
      const { data } = await supabase
        .from("interview_turns")
        .select(
          "id, session_id, user_id, question_text, grounding_citation, answer_text, paraphrase, status, decision_record_id, learning_moment_draft, learning_moment_id, created_at"
        )
        .eq("session_id", sessionId)
        .order("created_at", { ascending: true });
      return (data ?? []) as InterviewTurnRow[];
    },
    async getTurn(id) {
      const { data } = await supabase
        .from("interview_turns")
        .select(
          "id, session_id, user_id, question_text, grounding_citation, answer_text, paraphrase, status, decision_record_id, learning_moment_draft, learning_moment_id, created_at"
        )
        .eq("id", id)
        .maybeSingle();
      return (data as InterviewTurnRow | null) ?? null;
    },
    async createTurn(row) {
      const { data, error } = await supabase
        .from("interview_turns")
        .insert(row)
        .select("id")
        .single();
      if (error) throw new InterviewError(error.message);
      return { id: data.id as string };
    },
    async updateTurn(id, patch) {
      const { error } = await supabase
        .from("interview_turns")
        .update(patch)
        .eq("id", id);
      if (error) throw new InterviewError(error.message);
    },
  };
}

/** Build the production dependencies for the signed-in user (RLS applies to every call). */
export async function defaultDeps(userId: string): Promise<InterviewDeps> {
  const supabase = await createClient();
  const decisionRepo = createSupabaseDecisionRecordRepository(supabase);
  return {
    retrieveEvidence: async (q) => {
      const r = await retriever.retrieveEvidence(q);
      return {
        found: r.found,
        context: r.context,
        sources: r.sources.map((s) => ({
          source: s.source,
          id: s.id,
          title: s.title,
        })),
      };
    },
    generateQuestion: async (input) => {
      const { text } = await runLLM({
        prompt: interviewQuestion,
        input,
        sink: supabaseSink,
        userId,
      });
      return text.trim();
    },
    // card 37.5 (ADR-0039): feed the project's persisted brief into question generation so the
    // interview stops re-asking what the project already establishes. Best-effort and
    // freshness-checked; readFreshBriefSummary returns null (→ ask as before) on any problem.
    loadProjectBrief: (projectId) => readFreshBriefSummary(projectId),
    classifyAnswer: async (input) => {
      const { data } = await runStructured({
        prompt: answerClassify,
        input,
        schema: answerClassificationSchema,
        sink: supabaseSink,
        userId,
      });
      return data;
    },
    listProjectFiles: async (projectId) => {
      const { data } = await supabase
        .from("files")
        .select("id, file_name, created_at")
        .eq("user_id", userId)
        .eq("project_id", projectId)
        .order("created_at", { ascending: true });
      return (data ?? []).map((row) => ({
        id: row.id as string,
        name: row.file_name as string,
        createdAt: row.created_at as string,
      }));
    },
    paraphrase: async (input) => {
      const { data } = await runStructured({
        prompt: interviewParaphrase,
        input,
        schema: cdmDraftSchema,
        sink: supabaseSink,
        userId,
      });
      return data;
    },
    detectLearningMoment: async (input) => {
      const { data } = await runStructured({
        prompt: learningMomentDetect,
        input,
        schema: learningMomentDetectionSchema,
        sink: supabaseSink,
        userId,
      });
      return groundLearningMoment(data);
    },
    saveLearningMoment: async ({
      userId: uid,
      draft,
      projectId,
      interviewSessionId,
    }) => {
      const result = await saveLearningMoment(
        createSupabaseLearningMomentRepository(supabase),
        {
          userId: uid,
          input: {
            kind: draft.kind,
            context: draft.context,
            shift: draft.shift,
            result: draft.result,
            duration: draft.duration ?? undefined,
          },
          projectId: projectId ?? null,
          interviewSessionId,
        }
      );
      if (!result.ok) throw new InterviewError(result.error);
      return { recordId: result.recordId };
    },
    saveRecord: async ({ userId: uid, draft }) => {
      const result = await saveDecisionRecord(decisionRepo, {
        userId: uid,
        input: {
          title: draft.title,
          situation: draft.situation,
          cue: draft.cue ?? undefined,
          decision: draft.decision,
          why: draft.why ?? undefined,
          outcome: draft.outcome,
          source: "self_reported",
        },
      });
      if (!result.ok) throw new InterviewError(result.error);
      const fields = {
        title: draft.title,
        situation: draft.situation,
        cue: draft.cue ?? undefined,
        decision: draft.decision,
        why: draft.why ?? undefined,
        outcome: draft.outcome,
      };
      // Index the accepted record as searchable evidence (Gap Check). Best-effort: the
      // record is saved, so an indexing failure must not fail the interview's save step.
      try {
        await indexDecisionRecordEvidence({
          recordId: result.recordId,
          fields,
        });
      } catch (err) {
        console.error("evidence indexing failed for interview record", err);
      }
      // Attribute competencies (ADR-0037, AC6): tag this self-reported record's text against the
      // framework via the SAME closed-RAG retrieval the file analysis uses (no model call), so the
      // matched skills roll up to its competency facets instead of leaving it under "Unfiled".
      // Best-effort for the same reason as indexing, and on the accept path only — the FSM makes
      // `saving` reachable only from `awaiting_confirmation` on accept, so HITL is unchanged.
      try {
        await tagRecordWithFrameworkSkills(supabase, {
          recordId: result.recordId,
          userId: uid,
          fields,
        });
      } catch (err) {
        console.error(
          "framework skill tagging failed for interview record",
          err
        );
      }
      return { recordId: result.recordId };
    },
    repo: supabaseInterviewRepository(supabase),
  };
}
