import { describe, it, expect } from "vitest";
import { selectSkillTags, toRecordTagRow } from "./skill-tagging";
import type { Candidate } from "@/lib/file-analysis/types";

function candidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    id: "ref-1",
    source: "techfleet-spf",
    entityType: "skills",
    externalId: "vision-formation",
    name: "Vision Formation",
    description: null,
    ...overrides,
  };
}

describe("selectSkillTags", () => {
  it("keeps only framework 'skills' candidates, dropping other entity types", () => {
    const candidates = [
      candidate({ id: "a", name: "Vision Formation" }),
      candidate({ id: "b", entityType: "deliverables", name: "Roadmap" }),
      candidate({ id: "c", entityType: "job-functions", name: "PM" }),
      candidate({
        id: "d",
        source: "onet",
        entityType: "occupation",
        name: "Managers",
      }),
      candidate({ id: "e", name: "Backlog Management" }),
    ];
    expect(selectSkillTags(candidates)).toEqual([
      { referenceItemId: "a", entityType: "skills", name: "Vision Formation" },
      {
        referenceItemId: "e",
        entityType: "skills",
        name: "Backlog Management",
      },
    ]);
  });

  it("deduplicates by reference_item id (first-seen wins)", () => {
    const candidates = [
      candidate({ id: "a", name: "Vision Formation" }),
      candidate({ id: "a", name: "Vision Formation (dup)" }),
    ];
    expect(selectSkillTags(candidates)).toEqual([
      { referenceItemId: "a", entityType: "skills", name: "Vision Formation" },
    ]);
  });

  it("returns an empty list when no candidate is a skill (honest 'still Unfiled')", () => {
    expect(selectSkillTags([])).toEqual([]);
    expect(
      selectSkillTags([candidate({ entityType: "practices", name: "X" })])
    ).toEqual([]);
  });
});

describe("toRecordTagRow", () => {
  it("maps a selected skill tag to an own-rows record_reference_tags row", () => {
    const tag = {
      referenceItemId: "ref-9",
      entityType: "skills",
      name: "Stakeholder Management",
    };
    expect(toRecordTagRow(tag, { userId: "u1", recordId: "rec-1" })).toEqual({
      user_id: "u1",
      decision_record_id: "rec-1",
      reference_item_id: "ref-9",
      entity_type: "skills",
    });
  });
});
