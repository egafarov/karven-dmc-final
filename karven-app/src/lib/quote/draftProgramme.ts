// DR-A — THE DRAFT PROGRAMME, AND WHY IT MUST NOT FREEZE. Pure, import-light.
//
// THE DEFECT THIS EXISTS FOR. The quote builder held its programme in a `useState` INITIALIZER:
//
//     const [program, setProgram] = useState(() => {
//       const fromSnap = cleanProgram(loaded?.snapshot?.program);
//       if (fromSnap.length) return fromSnap;
//       const totalN = stays.reduce((a, s) => a + Math.max(0, Math.floor(s.nights)), 0);
//       return seedProgram(totalN + 1);
//     });
//
// An initializer runs ONCE, at mount, and it read `stays` as they were at that instant — which for
// a new quote is the PLACEHOLDER seed (`props.hotels.slice(0, 3)`, nights [2, 1, 3]). The operator
// then builds the real itinerary and the programme never moves, because CORE-2B makes the
// programme the sole authority for duration ("hotels occupy nights, never define them"). So the
// saved end_date, the reservation it converts into, and the header summary all reported a number
// computed before the operator had entered anything.
//
// It looked hardcoded at "+3 nights" because the frozen value depends only on how many hotels the
// catalogue happened to show at mount: 2 visible hotels seed 2+1 = 3 nights, and every reservation
// that tester made reported the same 3 nights whether it had six stays or one.
//
// CORE-2B IS NOT CHANGED BY THIS MODULE. The programme is still the only authoritative source of
// tour duration and hotel stays still never become the persisted source of truth. What changes is
// only the DRAFT the operator starts from: while they have not written a programme themselves, the
// draft follows the stays instead of a stale snapshot of them; the moment they touch it, it is
// theirs and nothing rewrites it.

import { seedProgram, type ProgramDay } from "./program";

/** Σ nights over builder stays. Defensive about shape: the caller is a React state array today,
 *  and a snapshot's `stays` tomorrow. Mirrors stayNightsFromSnapshot's arithmetic exactly —
 *  pinned in the tests so the two entry points cannot drift into two different totals. */
export function stayNightsOf(stays: unknown): number {
  if (!Array.isArray(stays)) return 0;
  return (stays as unknown[]).reduce<number>((sum, s) => {
    const n = s && typeof s === "object" ? Number((s as { nights?: unknown }).nights) : 0;
    return sum + (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  }, 0);
}

/**
 * The programme a quote should START from when the operator has not written one.
 *
 * days = nights + 1, the CORE-2B identity — so N accommodation nights offer an N+1 day skeleton.
 *
 * ZERO NIGHTS RETURNS AN EMPTY PROGRAMME, and that is the honest-incomplete part of this fix. An
 * empty programme means `programmeDayCountFromSnapshot` is 0, which makes deriveNewQuoteDuration
 * return `tourDuration: null`, which the builder already surfaces as its authored
 * "A quotation needs a programme of at least 2 days" refusal. A one-day skeleton would instead
 * have produced 0 nights and, before that, a fabricated trip out of nothing. Nothing here invents
 * a duration for a booking that does not state one.
 */
export function draftProgramme(stays: unknown): ProgramDay[] {
  const nights = stayNightsOf(stays);
  return nights > 0 ? seedProgram(nights + 1) : [];
}

/**
 * What the builder actually shows and saves.
 *
 * `edited` is the operator's OWN programme — a loaded snapshot's, or one they have since typed
 * into. `null` means they have never touched it, and only then does the draft apply. This is the
 * whole "seeded while untouched, frozen once touched" rule, in one expression, so there is no
 * effect to mis-order and no second copy of the programme to fall out of step.
 */
export function effectiveProgramme(edited: ProgramDay[] | null, draft: ProgramDay[]): ProgramDay[] {
  return edited ?? draft;
}

/** Has the operator made the programme their own? Equivalent to `edited !== null`, named so the
 *  screen and the tests can say what they mean instead of testing a null. */
export const programmeIsOperatorOwned = (edited: ProgramDay[] | null): boolean => edited !== null;

/**
 * The builder's `setProgram`, as a pure state transition: given the operator's copy (or null),
 * the current draft, and whatever the call site passed, produce the operator's NEW copy.
 *
 * It lives here rather than inline in the component for one reason that matters: this is the step
 * where a draft becomes the operator's own. Every existing call site keeps its familiar
 * `setProgram(prev => …)` shape, and the `prev` those callbacks receive is the programme the
 * operator is actually looking at — the draft, if they have not written one yet. Editing day 3 of
 * a six-day draft therefore keeps days 1, 2 and 4-6 instead of starting from nothing, and from
 * that moment on the whole programme is theirs and no stay change rewrites it.
 *
 * The return type is non-null by construction: an edit ALWAYS takes ownership, including an edit
 * that empties the programme. Falling back to the draft on an empty result would resurrect the
 * defect in miniature — the operator deletes the days and the stays quietly put some back.
 */
export function applyProgrammeEdit(
  edited: ProgramDay[] | null,
  draft: ProgramDay[],
  updater: ProgramDay[] | ((prev: ProgramDay[]) => ProgramDay[]),
): ProgramDay[] {
  const base = effectiveProgramme(edited, draft);
  return typeof updater === "function" ? updater(base) : updater;
}
