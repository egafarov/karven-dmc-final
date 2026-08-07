// DR-2 — SEED HOLD STAY DATES FROM THE SNAPSHOT. Pure, and deliberately import-free.
//
// PR #120 made a hold's check_in / check_out visible, editable and the thing the list is ordered
// by. It did not change where a SEEDED hold gets them, which was nowhere: createDefaultHolds wrote
// one row per snapshot stay with no dates at all, so the screen built to show the route in travel
// order opened on a column of em dashes and somebody re-typed, by hand, dates the booking already
// knew.
//
// WHAT THE SNAPSHOT ACTUALLY HOLDS (verified in source before this module was written, not assumed):
//   · QuoteClient freezes `{ startDate, market, stays, checkIns, ... }`. The saved `stays` are UI
//     stays — { hotelId, hotelName, nights, board, ... } — and carry NO checkIn of their own.
//   · check-in dates live in a SEPARATE parallel array, `checkIns: string[]`, built as
//         if (!startDateOk) return stays.map(() => "");
//         for (const s of stays) { out.push(addDaysStr(startDate, acc)); acc += Math.max(0, Math.floor(s.nights)); }
//     so it has exactly stays.length entries, in stays order, in BOTH branches. Three production
//     screens already index it positionally (sales-itinerary, guide-sheet, voucher).
//   · conversion preserves that alignment: applyPicksToSnapshot maps stays 1:1 by index, swapping
//     only the hotel identity, and leaves nights frozen and checkIns untouched.
//
// NO NEW BUSINESS RULE. `check_out = check_in + nights` is the arithmetic the snapshot is already
// built on: buildQuoteHotels prices the nights checkIn+0 … checkIn+nights-1, and the checkIns chain
// itself advances by exactly `nights`. This module reads that back; it does not decide anything.
//
// IMPORT-FREE ON PURPOSE. `addDaysStr` already exists in lib/quote/build, but that module pulls in
// the rate resolver and the pricing engine. Adding days is four lines; coupling the hold seeder to
// the pricing build graph to borrow them is not a trade worth making.

/** What a seeded hold gets. Both null means "the booking does not say" — never a guess. */
export interface SeededStayDates {
  readonly check_in: string | null;
  readonly check_out: string | null;
}

/** Nothing known. Named so the blank case reads as a decision rather than a fallthrough. */
export const NO_SEEDED_STAY: SeededStayDates = Object.freeze({ check_in: null, check_out: null });

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day, or null. The regex alone would accept 2026-02-30 and 2026-13-01; the UTC
 *  round-trip is what rejects them, because Date normalises rather than refuses. */
export function parseIsoDay(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = ISO.exec(v.trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  if (!Number.isFinite(t)) return null;
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? v.trim() : null;
}

/** Whole nights actually stayed, or null. Rejects 0, negatives, fractions, NaN, Infinity and
 *  anything non-numeric. Zero is rejected on purpose: a hold for no nights is not a stay, and
 *  writing check_out = check_in would state one. */
export function parseNights(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  if (!Number.isInteger(n)) return null;
  return n >= 1 ? n : null;
}

/** `iso` + `days`, in UTC, so month and year boundaries and leap days are the calendar's problem
 *  and not this module's. */
export function addDays(iso: string, days: number): string {
  const m = ISO.exec(iso);
  if (!m) return iso;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * The stay dates for the hold seeded from `stays[index]`.
 *
 * @param checkIns the snapshot's `checkIns` — read defensively, because a legacy or hand-edited
 *                 snapshot may not have one, may not have an array there, and may be shorter than
 *                 `stays` even though the builder cannot produce that.
 * @param index    the position in the ORIGINAL `stays` array. Callers that filter stays before
 *                 mapping MUST capture this first: taking it after a filter shifts every later
 *                 stay onto somebody else's dates, which is worse than having none.
 * @param nights   that stay's `nights`, unvalidated.
 *
 * Missing or unusable on either side leaves BOTH blank, per the slice rule: a hold whose stay the
 * booking does not state keeps the blank it has today. Nothing here falls back to the reservation
 * start date — the only accepted source is the check-in the snapshot itself recorded.
 */
export function seedStayDates(checkIns: unknown, index: number, nights: unknown): SeededStayDates {
  if (!Array.isArray(checkIns)) return NO_SEEDED_STAY;
  if (!Number.isInteger(index) || index < 0 || index >= checkIns.length) return NO_SEEDED_STAY;
  const checkIn = parseIsoDay(checkIns[index]);
  if (checkIn === null) return NO_SEEDED_STAY;
  const n = parseNights(nights);
  if (n === null) return NO_SEEDED_STAY;
  return { check_in: checkIn, check_out: addDays(checkIn, n) };
}
