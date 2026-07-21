// S4b / LEG-011 — PURE UI-side wrapper over the itineraryAutoNotes engine for the Constructor
// confirmation flow. No React / Next / Supabase / DB — tested in autoNotesUi.test.ts. Relative imports
// (no "@/") keep it resolvable under the vitest config, matching itineraryAutoNotes.ts.
//
// It maps the Constructor's local plan-item list (structurally an AutoNoteItemView plus a client-only
// `lid`) to the engine and returns list transformations for the operator actions:
//   * computeUiAutoNotePlan  — derive + 3-way plan + summary + the "no return note" hint.
//   * applySafeAutoNotes     — apply ONLY the safe buckets (insert/refresh/remove); NEVER conflicts, so a
//                              human-edited auto note is never overwritten. Recomputes the plan from the
//                              CURRENT list inside the call (never a stale render).
//   * keepMineAutoNote       — resolve one conflict by adopting the human edit as a manual note.
//   * useAutoNote            — resolve one conflict by taking the derived auto note (restamped pristine).
// Generic over T so the caller's exact row type (with its extra Constructor fields) is preserved.

import {
  deriveAutoNotes, computeAutoNoteApplicationPlan, summarizeAutoNotePlan, autoNoteToPlanItemInput,
  AUTO_ORIGIN, MANUAL_ORIGIN,
  type AutoNoteItemView, type DerivedAutoNote, type AutoNoteApplicationPlan, type AutoNotePlanSummary,
  type AutoNotePlanItemInput,
} from "./itineraryAutoNotes";

/** A Constructor list row: everything the engine reads, plus the client-only stable id. */
export type UiAutoNoteItem = AutoNoteItemView & { lid: string };

export interface UiAutoNotePlan {
  derived: DerivedAutoNote[];
  plan: AutoNoteApplicationPlan;
  summary: AutoNotePlanSummary;
  /** true when the list has items + at least one derived auto note, but NO Return note was derived (the
   *  last day has no derivable city). Drives the advisory hint — the engine never fabricates a place. */
  returnHint: boolean;
}

/** Derive notes + the 3-way application plan for the current list. Pure + synchronous. */
export function computeUiAutoNotePlan<T extends UiAutoNoteItem>(list: T[]): UiAutoNotePlan {
  const items = Array.isArray(list) ? list : [];
  const derived = deriveAutoNotes(items);
  const plan = computeAutoNoteApplicationPlan(items, derived);
  const summary = summarizeAutoNotePlan(plan);
  const returnHint = items.length > 0 && derived.length > 0 && !derived.some((d) => d.role === "return");
  return { derived, plan, summary, returnHint };
}

/**
 * Apply ONLY the safe buckets (toInsert / toRefresh / toRemove). Conflicts are NEVER touched here, so a
 * human-edited auto note can never be overwritten by this path. The plan is recomputed from the CURRENT
 * list inside this function. `makeInserted` turns the engine's persistence-ready fields into a full
 * Constructor row (adds the client-only lid + any defaults the row needs).
 */
export function applySafeAutoNotes<T extends UiAutoNoteItem>(
  list: T[],
  makeInserted: (pi: AutoNotePlanItemInput) => T,
): T[] {
  const items = Array.isArray(list) ? list : [];
  const derived = deriveAutoNotes(items);
  const plan: AutoNoteApplicationPlan = computeAutoNoteApplicationPlan(items, derived);
  const removeLids = new Set(plan.toRemove.map((x) => (x as T).lid));
  const refreshByLid = new Map<string, DerivedAutoNote>(plan.toRefresh.map((r) => [(r.from as T).lid, r.to]));
  const kept: T[] = items
    .filter((x) => !removeLids.has(x.lid))
    .map((x) => {
      const to = refreshByLid.get(x.lid);
      return to ? ({ ...x, title: to.title, autoHash: to.hash, origin: AUTO_ORIGIN } as T) : x;
    });
  for (const note of plan.toInsert) kept.push(makeInserted(autoNoteToPlanItemInput(note)));
  return kept;
}

/** Conflict resolution — "Keep mine": adopt the human-edited auto note as a plain manual note, so it is
 *  no longer flagged (and never auto-refreshed/removed). No other row changes. */
export function keepMineAutoNote<T extends UiAutoNoteItem>(list: T[], lid: string): T[] {
  return (Array.isArray(list) ? list : []).map((x) =>
    x.lid === lid ? ({ ...x, origin: MANUAL_ORIGIN, autoHash: null } as T) : x);
}

/** Conflict resolution — "Use auto": replace the edited note with the derived auto note, restamped as a
 *  pristine auto row (fresh fingerprint). */
export function adoptAutoNote<T extends UiAutoNoteItem>(list: T[], lid: string, desired: DerivedAutoNote): T[] {
  return (Array.isArray(list) ? list : []).map((x) =>
    x.lid === lid ? ({ ...x, title: desired.title, origin: AUTO_ORIGIN, autoHash: desired.hash } as T) : x);
}
