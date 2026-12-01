import { describe, it, expect } from "vitest";
import type {
  CdmDraft,
  GroundedQuestion,
  InterviewEvent,
  InterviewState,
  InterviewStatus,
} from "./types";
import {
  createInterview,
  createTimelineInterview,
  reduce,
  budgetReached,
  QUESTION_HARD_CAP,
  DEFAULT_QUESTION_BUDGET,
  DEFAULT_TIMELINE_QUESTION_BUDGET,
  BREAKER_THRESHOLD,
} from "./machine";
import type { Timeline } from "./timeline";

const QUESTION: GroundedQuestion = {
  text: "Walk me through a decision you made on this project.",
  citation: { source: "file", id: "slide-7", title: "Migration plan" },
};

const TIMELINE: Timeline = [
  {
    id: "entry-0",
    label: "Kickoff",
    date: "2026-10-01",
    fileIds: ["f1"],
    versionHint: null,
  },
];

const DRAFT: CdmDraft = {
  title: "Chose Postgres",
  situation: "Needed a datastore.",
  cue: null,
  decision: "Picked Postgres.",
  why: null,
  outcome: "Shipped on time.",
};

/** Fold a list of events onto a fresh interview (default or given budget). */
function drive(
  events: InterviewEvent[],
  opts?: { questionBudget?: number }
): InterviewState {
  return events.reduce(reduce, createInterview(opts));
}

const toAwaitingAnswer: InterviewEvent[] = [
  { type: "plan_ready" },
  { type: "question_ready", question: QUESTION },
];
const toParaphrasing: InterviewEvent[] = [
  ...toAwaitingAnswer,
  {
    type: "answer_submitted",
    answer: "We chose Postgres because of reporting.",
  },
];
const toConfirmation: InterviewEvent[] = [
  ...toParaphrasing,
  { type: "paraphrase_ready", draft: DRAFT, learningMoment: null },
];

const LM_DRAFT = {
  kind: "pivot" as const,
  context: "Mid-migration the dual-write kept drifting.",
  shift: "Switched from dual-write to a read-repair backfill.",
  result: "Cutover drift dropped to zero.",
  duration: null,
};
// A paraphrase that also carried a detected learning moment (ADR-0025).
const toConfirmationWithLM: InterviewEvent[] = [
  ...toParaphrasing,
  { type: "paraphrase_ready", draft: DRAFT, learningMoment: LM_DRAFT },
];

// The near-duplicates the orchestrator would surface (GF5, ADR-0029): resolved to record ids.
const CANDIDATES = [
  {
    recordId: "rec-9",
    title: "Idempotent payment capture",
    similarity: 0.9,
    score: 0.5,
  },
];
// accept now runs the dedupe check first; with no near-duplicate it falls through to saving.
const acceptNoDup: InterviewEvent[] = [
  { type: "accept" },
  { type: "no_duplicates" },
];

describe("createInterview", () => {
  it("starts in planning with zeroed counters and the default budget", () => {
    const s = createInterview();
    expect(s.status).toBe("planning");
    expect(s.askedCount).toBe(0);
    expect(s.failureCount).toBe(0);
    expect(s.questionBudget).toBe(DEFAULT_QUESTION_BUDGET);
  });

  it("clamps a too-large budget down to the hard cap", () => {
    expect(createInterview({ questionBudget: 50 }).questionBudget).toBe(
      QUESTION_HARD_CAP
    );
  });

  it("clamps a zero or negative budget up to at least one", () => {
    expect(createInterview({ questionBudget: 0 }).questionBudget).toBe(1);
    expect(createInterview({ questionBudget: -5 }).questionBudget).toBe(1);
  });

  it("keeps a budget within range unchanged", () => {
    expect(createInterview({ questionBudget: 4 }).questionBudget).toBe(4);
  });
});

describe("timeline phase (ADR-0021)", () => {
  it("createTimelineInterview starts in drafting_timeline with the timeline budget", () => {
    const s = createTimelineInterview();
    expect(s.status).toBe("drafting_timeline");
    expect(s.askedCount).toBe(0);
    expect(s.failureCount).toBe(0);
    expect(s.questionBudget).toBe(DEFAULT_TIMELINE_QUESTION_BUDGET);
  });

  it("clamps the timeline budget to the hard cap", () => {
    expect(createTimelineInterview({ questionBudget: 99 }).questionBudget).toBe(
      QUESTION_HARD_CAP
    );
  });

  it("drafting_timeline --timeline_drafted--> awaiting_timeline carrying the timeline", () => {
    const s = reduce(createTimelineInterview(), {
      type: "timeline_drafted",
      timeline: TIMELINE,
    });
    expect(s.status).toBe("awaiting_timeline");
    if (s.status === "awaiting_timeline") expect(s.timeline).toEqual(TIMELINE);
  });

  it("awaiting_timeline --timeline_confirmed--> asking (no question spent yet)", () => {
    const drafted = reduce(createTimelineInterview(), {
      type: "timeline_drafted",
      timeline: TIMELINE,
    });
    const s = reduce(drafted, { type: "timeline_confirmed" });
    expect(s.status).toBe("asking");
    expect(s.askedCount).toBe(0);
  });

  it("a confirmed empty (manual) timeline still starts the loop", () => {
    const drafted = reduce(createTimelineInterview(), {
      type: "timeline_drafted",
      timeline: [],
    });
    expect(reduce(drafted, { type: "timeline_confirmed" }).status).toBe(
      "asking"
    );
  });
});

describe("conclusion redirect (ADR-0021)", () => {
  it("paraphrasing --needs_redirect--> awaiting_answer with the same question", () => {
    const s = reduce(drive(toParaphrasing), {
      type: "needs_redirect",
      hint: "Tell me what you noticed, not how it turned out.",
    });
    expect(s.status).toBe("awaiting_answer");
    if (s.status === "awaiting_answer") {
      expect(s.question).toEqual(QUESTION);
      expect(s.redirectHint).toBe(
        "Tell me what you noticed, not how it turned out."
      );
    }
  });

  it("is budget-neutral: a redirect never changes asked_count", () => {
    const before = drive(toParaphrasing);
    expect(before.askedCount).toBe(1);
    const after = reduce(before, { type: "needs_redirect", hint: "again" });
    expect(after.askedCount).toBe(1);
  });

  it("repeated redirects cannot push the loop toward complete", () => {
    let s: InterviewState = drive(toParaphrasing, { questionBudget: 1 });
    for (let i = 0; i < 5; i++) {
      s = reduce(s, { type: "needs_redirect", hint: "again" });
      expect(s.status).toBe("awaiting_answer");
      expect(s.askedCount).toBe(1);
      // Re-answer to return to paraphrasing for the next redirect.
      s = reduce(s, { type: "answer_submitted", answer: "it went well" });
      expect(s.status).toBe("paraphrasing");
    }
  });

  it("resets the failure counter on a successful classification (redirect)", () => {
    let s: InterviewState = drive(toParaphrasing);
    s = reduce(s, { type: "llm_failed" });
    expect(s.failureCount).toBe(1);
    s = reduce(s, { type: "needs_redirect", hint: "again" });
    expect(s.failureCount).toBe(0);
  });
});

describe("happy-path transitions", () => {
  it("planning --plan_ready--> asking", () => {
    expect(reduce(createInterview(), { type: "plan_ready" }).status).toBe(
      "asking"
    );
  });

  it("asking --question_ready--> awaiting_answer and increments asked_count", () => {
    const s = drive(toAwaitingAnswer);
    expect(s.status).toBe("awaiting_answer");
    expect(s.askedCount).toBe(1);
  });

  it("awaiting_answer --answer_submitted--> paraphrasing", () => {
    const s = drive(toParaphrasing);
    expect(s.status).toBe("paraphrasing");
  });

  it("paraphrasing --paraphrase_ready--> awaiting_confirmation", () => {
    const s = drive(toConfirmation);
    expect(s.status).toBe("awaiting_confirmation");
    if (s.status === "awaiting_confirmation") {
      expect(s.draft).toEqual(DRAFT);
    }
  });

  it("awaiting_confirmation --accept--> checking_duplicate (dedupe check first, no write)", () => {
    const s = drive([...toConfirmation, { type: "accept" }]);
    expect(s.status).toBe("checking_duplicate");
  });

  it("checking_duplicate --no_duplicates--> saving", () => {
    const s = drive([...toConfirmation, ...acceptNoDup]);
    expect(s.status).toBe("saving");
    if (s.status === "saving") expect(s.draft).toEqual(DRAFT);
  });

  it("saving --saved--> asking (next question) when budget remains", () => {
    const s = drive([...toConfirmation, ...acceptNoDup, { type: "saved" }], {
      questionBudget: 6,
    });
    expect(s.status).toBe("asking");
    expect(s.askedCount).toBe(1);
  });
});

describe("dedupe gate (GF5, ADR-0029)", () => {
  it("checking_duplicate --duplicates_found--> awaiting_dedupe_decision carrying candidates", () => {
    const s = drive([
      ...toConfirmation,
      { type: "accept" },
      { type: "duplicates_found", candidates: CANDIDATES },
    ]);
    expect(s.status).toBe("awaiting_dedupe_decision");
    if (s.status === "awaiting_dedupe_decision") {
      expect(s.candidates).toEqual(CANDIDATES);
      expect(s.draft).toEqual(DRAFT);
    }
  });

  it("awaiting_dedupe_decision --save_new--> saving (create a new record)", () => {
    const s = drive([
      ...toConfirmation,
      { type: "accept" },
      { type: "duplicates_found", candidates: CANDIDATES },
      { type: "save_new" },
    ]);
    expect(s.status).toBe("saving");
    if (s.status === "saving") expect(s.draft).toEqual(DRAFT);
  });

  it("awaiting_dedupe_decision --link_existing--> linking carrying the record id", () => {
    const s = drive([
      ...toConfirmation,
      { type: "accept" },
      { type: "duplicates_found", candidates: CANDIDATES },
      { type: "link_existing", recordId: "rec-9" },
    ]);
    expect(s.status).toBe("linking");
    if (s.status === "linking") expect(s.recordId).toBe("rec-9");
  });

  it("awaiting_dedupe_decision --reject--> asking (cancel, nothing saved)", () => {
    const s = drive(
      [
        ...toConfirmation,
        { type: "accept" },
        { type: "duplicates_found", candidates: CANDIDATES },
        { type: "reject" },
      ],
      { questionBudget: 6 }
    );
    expect(s.status).toBe("asking");
  });

  it("linking --saved--> asking when no learning moment was detected", () => {
    const s = drive(
      [
        ...toConfirmation,
        { type: "accept" },
        { type: "duplicates_found", candidates: CANDIDATES },
        { type: "link_existing", recordId: "rec-9" },
        { type: "saved" },
      ],
      { questionBudget: 6 }
    );
    expect(s.status).toBe("asking");
  });

  it("linking --saved--> awaiting_learning_moment when a moment rode along", () => {
    const s = drive(
      [
        ...toConfirmationWithLM,
        { type: "accept" },
        { type: "duplicates_found", candidates: CANDIDATES },
        { type: "link_existing", recordId: "rec-9" },
        { type: "saved" },
      ],
      { questionBudget: 6 }
    );
    expect(s.status).toBe("awaiting_learning_moment");
    if (s.status === "awaiting_learning_moment") {
      expect(s.learningMoment).toEqual(LM_DRAFT);
    }
  });

  it("linking carries the learning moment but not a new draft (no new record)", () => {
    const s = drive([
      ...toConfirmationWithLM,
      { type: "accept" },
      { type: "duplicates_found", candidates: CANDIDATES },
      { type: "link_existing", recordId: "rec-9" },
    ]);
    expect(s.status).toBe("linking");
    if (s.status === "linking") expect(s.learningMoment).toEqual(LM_DRAFT);
  });
});

describe("confirmation branches other than accept", () => {
  it("awaiting_confirmation --edit--> awaiting_answer with the same question (no re-count)", () => {
    const s = drive([...toConfirmation, { type: "edit" }]);
    expect(s.status).toBe("awaiting_answer");
    expect(s.askedCount).toBe(1);
    if (s.status === "awaiting_answer") {
      expect(s.question).toEqual(QUESTION);
    }
  });

  it("awaiting_confirmation --reject--> asking (next question), nothing saved", () => {
    const s = drive([...toConfirmation, { type: "reject" }], {
      questionBudget: 6,
    });
    expect(s.status).toBe("asking");
  });
});

describe("learning-moment gate (ADR-0025)", () => {
  it("carries a detected learning moment onto awaiting_confirmation and into saving", () => {
    const confirming = drive(toConfirmationWithLM);
    expect(confirming.status).toBe("awaiting_confirmation");
    if (confirming.status === "awaiting_confirmation") {
      expect(confirming.learningMoment).toEqual(LM_DRAFT);
    }
    const checking = reduce(confirming, { type: "accept" });
    const saving = reduce(checking, { type: "no_duplicates" });
    expect(saving.status).toBe("saving");
    if (saving.status === "saving") {
      expect(saving.learningMoment).toEqual(LM_DRAFT);
    }
  });

  it("saving --saved--> awaiting_learning_moment when a moment was detected", () => {
    const s = drive(
      [...toConfirmationWithLM, ...acceptNoDup, { type: "saved" }],
      {
        questionBudget: 6,
      }
    );
    expect(s.status).toBe("awaiting_learning_moment");
    if (s.status === "awaiting_learning_moment") {
      expect(s.learningMoment).toEqual(LM_DRAFT);
    }
  });

  it("saving --saved--> asking (skips the gate) when NO moment was detected (AC4)", () => {
    const s = drive([...toConfirmation, ...acceptNoDup, { type: "saved" }], {
      questionBudget: 6,
    });
    expect(s.status).toBe("asking");
  });

  it("awaiting_learning_moment --accept--> saving_learning_moment (the ONLY way in)", () => {
    const s = drive(
      [
        ...toConfirmationWithLM,
        ...acceptNoDup,
        { type: "saved" },
        { type: "accept" },
      ],
      { questionBudget: 6 }
    );
    expect(s.status).toBe("saving_learning_moment");
    if (s.status === "saving_learning_moment") {
      expect(s.learningMoment).toEqual(LM_DRAFT);
    }
  });

  it("awaiting_learning_moment --reject--> asking, nothing saved", () => {
    const s = drive(
      [
        ...toConfirmationWithLM,
        ...acceptNoDup,
        { type: "saved" },
        { type: "reject" },
      ],
      { questionBudget: 6 }
    );
    expect(s.status).toBe("asking");
  });

  it("awaiting_learning_moment --pause--> paused (reason: user)", () => {
    const s = drive([
      ...toConfirmationWithLM,
      ...acceptNoDup,
      { type: "saved" },
      { type: "pause" },
    ]);
    expect(s.status).toBe("paused");
    if (s.status === "paused") expect(s.reason).toBe("user");
  });

  it("saving_learning_moment --saved--> asking (gate complete)", () => {
    const s = drive(
      [
        ...toConfirmationWithLM,
        ...acceptNoDup,
        { type: "saved" },
        { type: "accept" },
        { type: "saved" },
      ],
      { questionBudget: 6 }
    );
    expect(s.status).toBe("asking");
  });

  it("editing a record drops its learning moment (re-detected next answer)", () => {
    const s = drive([...toConfirmationWithLM, { type: "edit" }]);
    expect(s.status).toBe("awaiting_answer");
  });
});

describe("skip and pause / resume", () => {
  it("awaiting_answer --answer_skipped--> asking", () => {
    const s = drive([...toAwaitingAnswer, { type: "answer_skipped" }], {
      questionBudget: 6,
    });
    expect(s.status).toBe("asking");
  });

  it("treats an empty answer as a skip (no paraphrasing)", () => {
    const s = drive(
      [...toAwaitingAnswer, { type: "answer_submitted", answer: "   " }],
      {
        questionBudget: 6,
      }
    );
    expect(s.status).toBe("asking");
  });

  it("awaiting_answer --pause--> paused (reason: user)", () => {
    const s = drive([...toAwaitingAnswer, { type: "pause" }]);
    expect(s.status).toBe("paused");
    if (s.status === "paused") expect(s.reason).toBe("user");
  });

  it("paused --resume--> asking, preserving asked_count", () => {
    const s = drive(
      [...toAwaitingAnswer, { type: "pause" }, { type: "resume" }],
      { questionBudget: 6 }
    );
    expect(s.status).toBe("asking");
    expect(s.askedCount).toBe(1);
  });
});

describe("budget cap (hard loop bound)", () => {
  it("budgetReached is true only at or above the budget", () => {
    const base = createInterview({ questionBudget: 2 });
    expect(budgetReached({ ...base, askedCount: 1 })).toBe(false);
    expect(budgetReached({ ...base, askedCount: 2 })).toBe(true);
    expect(budgetReached({ ...base, askedCount: 3 })).toBe(true);
  });

  it("ends at complete after the saved question reaches the budget", () => {
    const s = drive([...toConfirmation, ...acceptNoDup, { type: "saved" }], {
      questionBudget: 1,
    });
    expect(s.status).toBe("complete");
  });

  it("one below the budget continues to asking", () => {
    const s = drive([...toConfirmation, ...acceptNoDup, { type: "saved" }], {
      questionBudget: 2,
    });
    expect(s.status).toBe("asking");
  });

  it("asking --question_ready--> complete when the budget is already spent", () => {
    // Build an asking state that already has askedCount === budget.
    const spent: InterviewState = {
      status: "asking",
      questionBudget: 1,
      askedCount: 1,
      failureCount: 0,
    };
    const s = reduce(spent, { type: "question_ready", question: QUESTION });
    expect(s.status).toBe("complete");
  });

  it("a skip that hits the budget ends the interview", () => {
    const atLimit: InterviewState = {
      status: "awaiting_answer",
      question: QUESTION,
      questionBudget: 1,
      askedCount: 1,
      failureCount: 0,
    };
    expect(reduce(atLimit, { type: "answer_skipped" }).status).toBe("complete");
  });
});

describe("circuit breaker", () => {
  it("stays recoverable below the threshold, counting consecutive failures", () => {
    let s: InterviewState = drive(toParaphrasing);
    for (let i = 1; i < BREAKER_THRESHOLD; i++) {
      s = reduce(s, { type: "llm_failed" });
      expect(s.status).toBe("paraphrasing");
      expect(s.failureCount).toBe(i);
    }
  });

  it("trips to paused (circuit_breaker) at the threshold", () => {
    let s: InterviewState = drive(toParaphrasing);
    for (let i = 0; i < BREAKER_THRESHOLD; i++) {
      s = reduce(s, { type: "llm_failed" });
    }
    expect(s.status).toBe("paused");
    if (s.status === "paused") expect(s.reason).toBe("circuit_breaker");
  });

  it("also trips during question generation (asking)", () => {
    let s: InterviewState = drive([{ type: "plan_ready" }]);
    for (let i = 0; i < BREAKER_THRESHOLD; i++) {
      s = reduce(s, { type: "llm_failed" });
    }
    expect(s.status).toBe("paused");
  });

  it("resets the failure counter on a successful question", () => {
    let s: InterviewState = drive([{ type: "plan_ready" }]);
    s = reduce(s, { type: "llm_failed" });
    expect(s.failureCount).toBe(1);
    s = reduce(s, { type: "question_ready", question: QUESTION });
    expect(s.failureCount).toBe(0);
  });

  it("resets the failure counter on a successful paraphrase", () => {
    let s: InterviewState = drive(toParaphrasing);
    s = reduce(s, { type: "llm_failed" });
    expect(s.failureCount).toBe(1);
    s = reduce(s, {
      type: "paraphrase_ready",
      draft: DRAFT,
      learningMoment: null,
    });
    expect(s.failureCount).toBe(0);
  });
});

describe("invalid events are ignored (no throw, state unchanged)", () => {
  it("returns the same state for an event that does not apply", () => {
    const planning = createInterview();
    expect(reduce(planning, { type: "accept" })).toBe(planning);
    const asking = drive([{ type: "plan_ready" }]);
    expect(
      reduce(asking, {
        type: "paraphrase_ready",
        draft: DRAFT,
        learningMoment: null,
      })
    ).toBe(asking);
  });

  it("complete is terminal — every event leaves it unchanged", () => {
    const complete = drive(
      [...toConfirmation, ...acceptNoDup, { type: "saved" }],
      {
        questionBudget: 1,
      }
    );
    expect(complete.status).toBe("complete");
    const events: InterviewEvent[] = [
      { type: "plan_ready" },
      { type: "resume" },
      { type: "accept" },
      { type: "saved" },
    ];
    for (const e of events) expect(reduce(complete, e)).toBe(complete);
  });
});

describe("HITL isolation invariant (R1 §3.4)", () => {
  // Build one representative state per status.
  const states: Record<InterviewStatus, InterviewState> = {
    drafting_timeline: createTimelineInterview(),
    awaiting_timeline: reduce(createTimelineInterview(), {
      type: "timeline_drafted",
      timeline: TIMELINE,
    }),
    planning: createInterview(),
    asking: drive([{ type: "plan_ready" }]),
    awaiting_answer: drive(toAwaitingAnswer),
    paraphrasing: drive(toParaphrasing),
    awaiting_confirmation: drive(toConfirmation),
    checking_duplicate: drive([...toConfirmation, { type: "accept" }]),
    awaiting_dedupe_decision: drive([
      ...toConfirmation,
      { type: "accept" },
      { type: "duplicates_found", candidates: CANDIDATES },
    ]),
    saving: drive([...toConfirmation, ...acceptNoDup]),
    linking: drive([
      ...toConfirmation,
      { type: "accept" },
      { type: "duplicates_found", candidates: CANDIDATES },
      { type: "link_existing", recordId: "rec-9" },
    ]),
    awaiting_learning_moment: drive([
      ...toConfirmationWithLM,
      ...acceptNoDup,
      { type: "saved" },
    ]),
    saving_learning_moment: drive([
      ...toConfirmationWithLM,
      ...acceptNoDup,
      { type: "saved" },
      { type: "accept" },
    ]),
    paused: drive([...toAwaitingAnswer, { type: "pause" }]),
    complete: drive([...toConfirmation, ...acceptNoDup, { type: "saved" }], {
      questionBudget: 1,
    }),
  };

  const allEvents: InterviewEvent[] = [
    { type: "timeline_drafted", timeline: TIMELINE },
    { type: "timeline_confirmed" },
    { type: "plan_ready" },
    { type: "question_ready", question: QUESTION },
    { type: "needs_redirect", hint: "again" },
    { type: "answer_submitted", answer: "something" },
    { type: "answer_skipped" },
    { type: "pause" },
    { type: "paraphrase_ready", draft: DRAFT, learningMoment: null },
    { type: "llm_failed" },
    { type: "accept" },
    { type: "edit" },
    { type: "reject" },
    { type: "no_duplicates" },
    { type: "duplicates_found", candidates: CANDIDATES },
    { type: "save_new" },
    { type: "link_existing", recordId: "rec-9" },
    { type: "saved" },
    { type: "resume" },
  ];

  it("saving is reachable ONLY from a user decision with no side effect in the prompt (GF5)", () => {
    for (const [status, state] of Object.entries(states)) {
      for (const event of allEvents) {
        const next = reduce(state, event);
        // We care about *entering* saving (a transition), not a saving state that
        // ignored an inapplicable event and returned itself unchanged.
        const enteredSaving =
          next.status === "saving" && state.status !== "saving";
        if (enteredSaving) {
          // Either no near-duplicate (auto-continue of accept) or an explicit "save new".
          const allowed =
            (status === "checking_duplicate" &&
              event.type === "no_duplicates") ||
            (status === "awaiting_dedupe_decision" &&
              event.type === "save_new");
          expect(allowed).toBe(true);
        }
      }
    }
  });

  it("linking is reachable ONLY from awaiting_dedupe_decision on link_existing (GF5)", () => {
    for (const [status, state] of Object.entries(states)) {
      for (const event of allEvents) {
        const next = reduce(state, event);
        const entered = next.status === "linking" && state.status !== "linking";
        if (entered) {
          expect(status).toBe("awaiting_dedupe_decision");
          expect(event.type).toBe("link_existing");
        }
      }
    }
  });

  it("checking_duplicate (the write-free check) is reachable ONLY from awaiting_confirmation on accept", () => {
    for (const [status, state] of Object.entries(states)) {
      for (const event of allEvents) {
        const next = reduce(state, event);
        const entered =
          next.status === "checking_duplicate" &&
          state.status !== "checking_duplicate";
        if (entered) {
          expect(status).toBe("awaiting_confirmation");
          expect(event.type).toBe("accept");
        }
      }
    }
  });

  it("saving_learning_moment is reachable ONLY from awaiting_learning_moment on accept (ADR-0025)", () => {
    for (const [status, state] of Object.entries(states)) {
      for (const event of allEvents) {
        const next = reduce(state, event);
        const entered =
          next.status === "saving_learning_moment" &&
          state.status !== "saving_learning_moment";
        if (entered) {
          expect(status).toBe("awaiting_learning_moment");
          expect(event.type).toBe("accept");
        }
      }
    }
  });

  it("every representative state actually has its own status", () => {
    for (const [status, state] of Object.entries(states)) {
      expect(state.status).toBe(status);
    }
  });
});
