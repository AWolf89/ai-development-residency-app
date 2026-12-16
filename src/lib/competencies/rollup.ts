/**
 * Curated `skill → competency` rollup (ADR-0037, Option A).
 *
 * The four competency facets — Leadership / Delivery / Stakeholders / Technical — are the
 * profile's filter tabs. They are **not** part of the Tech Fleet Skills & Practices framework:
 * they exist only as the hand-picked CHECK enum in migration `20261117140000`
 * (`decision_records.category`). The framework's own `Skill Type` field is just
 * Technical/Interpersonal, which does not map onto these four, so there is no framework field to
 * read a competency from directly.
 *
 * This module is the one authored link ADR-0037 calls for: a reviewed, static map from each of
 * the framework's 115 "skills" (ADR-0020) to the single competency it most demonstrates. It is
 * reference data — authored once and reviewed, not a per-record LLM guess (AC5) — so competency,
 * like Demonstrated Skills, is attributed from grounded evidence rather than hand-filed.
 *
 * Keys are the normalized skill display name (`skills.json`'s "Skill Name", lower-cased and
 * trimmed) because file tags carry the display name, not the slug (`getFileTagsByFile` →
 * `reference_items.name`). The set is complete: a test (`rollup.test.ts`) asserts every framework
 * skill name appears here, so a new framework skill cannot silently fall through to "Unfiled".
 *
 * No Supabase, no React — a pure lookup, unit-tested with canned inputs (Humble Object,
 * CLAUDE.md §3).
 */
import type { ClaimCategory } from "@/lib/claims/types";

/** A competency is exactly one of the four profile facets (the `decision_records.category` enum). */
export type Competency = ClaimCategory;

/**
 * The reviewed rollup: normalized framework skill name → competency. Grouped by competency for
 * review; the grouping is a comment only — order does not matter to the lookup.
 *
 * Review rationale (ADR-0037): each skill is assigned to the competency it most demonstrates —
 * direction-setting/influence/coaching → leadership; agile/PM/process execution and requirements
 * artifacts → delivery; communication/relationships/facilitation → stakeholders; engineering,
 * design craft, research methods and analysis → technical.
 */
export const SKILL_COMPETENCY_ROLLUP: Record<string, Competency> = {
  // leadership (13)
  "agile coaching": "leadership",
  "building influence": "leadership",
  "business acumen": "leadership",
  "buy-in generation": "leadership",
  coaching: "leadership",
  "customer experience strategy": "leadership",
  "decision-making": "leadership",
  "delivering feedback": "leadership",
  "go-to-market strategy": "leadership",
  initiative: "leadership",
  "product-market fit": "leadership",
  "strategic thinking": "leadership",
  "vision formation": "leadership",
  // delivery (22)
  "acceptance criteria creation": "delivery",
  "agile method selection": "delivery",
  "attention to detail": "delivery",
  "backlog management": "delivery",
  "behavior driven development (bdd) scenarios": "delivery",
  commitment: "delivery",
  "epic and feature management": "delivery",
  "kanban board management": "delivery",
  organization: "delivery",
  perserverence: "delivery",
  prioritization: "delivery",
  "process management": "delivery",
  "project management": "delivery",
  "qa test plan creation": "delivery",
  "release management": "delivery",
  "requirements management": "delivery",
  "scrum management": "delivery",
  "time management": "delivery",
  "use case scenarios": "delivery",
  "user stories": "delivery",
  "velocity measurement": "delivery",
  "working agreements": "delivery",
  // stakeholders (19)
  advocacy: "stakeholders",
  collaboration: "stakeholders",
  "conflict resolution": "stakeholders",
  "executive summaries": "stakeholders",
  "expectation setting": "stakeholders",
  interviewing: "stakeholders",
  "meeting facilitation": "stakeholders",
  negotiation: "stakeholders",
  presentation: "stakeholders",
  "public speaking": "stakeholders",
  "receiving feedback": "stakeholders",
  "relationship building": "stakeholders",
  "research facilitation": "stakeholders",
  "stakeholder management": "stakeholders",
  storytelling: "stakeholders",
  teamwork: "stakeholders",
  "verbal communication": "stakeholders",
  "workshop facilitation": "stakeholders",
  "written communication": "stakeholders",
  // technical (61)
  "a/b prototype testing": "technical",
  accessibility: "technical",
  "affinity mapping": "technical",
  "agile ux": "technical",
  "ai prompting": "technical",
  "algorithm design": "technical",
  "api's": "technical",
  "assumption formation": "technical",
  "blockchain programming languages": "technical",
  branding: "technical",
  "click testing": "technical",
  "cognitive-based accessibility": "technical",
  "command line scripting languages": "technical",
  "concept testing": "technical",
  "contextual inquiries": "technical",
  creativity: "technical",
  "critical thinking": "technical",
  "data analysis": "technical",
  "database architecture": "technical",
  "database management": "technical",
  "database queries": "technical",
  "design patterns": "technical",
  "design systems management": "technical",
  "design thinking": "technical",
  ethnography: "technical",
  "experiment design": "technical",
  "gestalt principles": "technical",
  "graphic design": "technical",
  heuristics: "technical",
  "icon design": "technical",
  "information architecture": "technical",
  "information hierarchy": "technical",
  "information security": "technical",
  "information visualization": "technical",
  "interaction design": "technical",
  "logical thinking": "technical",
  "making wireframes": "technical",
  "mental models": "technical",
  "motor-based accessibility": "technical",
  "network architecture": "technical",
  "object-oriented programming languages": "technical",
  "perceptual-based accessibility": "technical",
  "problem statements": "technical",
  "problem-solving": "technical",
  prototyping: "technical",
  "research analysis": "technical",
  "responsive design": "technical",
  "server-side scripting languages": "technical",
  "service design": "technical",
  signifiers: "technical",
  statistics: "technical",
  "survey design": "technical",
  "systems thinking": "technical",
  "tree testing": "technical",
  typography: "technical",
  "ui specifications for development": "technical",
  "usability testing": "technical",
  "user interface design": "technical",
  "ux research method selection": "technical",
  "visual signifiers": "technical",
  "web scripting languages": "technical",
};

/** Case/whitespace-insensitive key — the same normalization `demonstrated-skills` uses. */
function normalize(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * The competency a single framework skill rolls up to, or `null` when the name is not a known
 * framework skill (e.g. a non-skill tag passed in by mistake). Case/whitespace-insensitive.
 */
export function competencyForSkill(skillName: string): Competency | null {
  return SKILL_COMPETENCY_ROLLUP[normalize(skillName)] ?? null;
}
