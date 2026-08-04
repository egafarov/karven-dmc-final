// A-006 — HOW MANY DAYS DOES A SKELETON DAY PLAN HAVE, AND WHEN IS THE HONEST ANSWER "I CANNOT TELL"?
//
// `generateDaysFromSnapshot` has always answered the first question one way: "one day per night
// plus a final departure day", i.e. nights + 1, counting the nights by adding up `snapshot.stays`.
// For a reservation converted from a quotation that is correct and stays correct — the stays ARE
// the itinerary. THIS MODULE DOES NOT CHANGE THAT. nights + 1 is still nights + 1, and whenever
// the stays yield nights they still win, byte for byte.
//
// It was wrong for a DIRECT reservation, and silently so. directActions.ts freezes the whole
// snapshot as `{ direct, saleCurrency, fx, startDate }` and says so in its own comment: stays,
// program and results are ABSENT. So `snap.stays ?? []` is `[]`, the nights add up to 0, and the
// old `Math.max(1, 0 + 1)` produced exactly ONE day — for a three-day booking, for a ten-day
// booking, for every direct reservation there will ever be. The operator then read
// "Generated 1-day skeleton from the booking." and had no way to tell the booking was never
// consulted. Alpha found this on a 10–12 Sep 2026 reservation that should have had 3 days.
//
// So this module adds a SECOND SOURCE for the nights, used ONLY when the stays yield none —
// exactly the shape the start date already has in that same function ("The reservation column
// wins, then the snapshot"). The second source is the reservation's own persisted `start_date` /
// `end_date` columns, so nothing is invented: 10 Sep → 12 Sep inclusive is 3 calendar days,
// which is the same 2 nights + 1 the stays branch would have produced.
//
// AND IT REFUSES. This is the part that matters more than the arithmetic. The old floor of 1 was
// not a floor, it was a GUESS wearing the clothes of an answer: a reservation with no stays and
// no usable end date got a one-row plan that looks generated and decided, and that row then
// prints on a voucher and a guide sheet. `null` here means "the booking does not say", and the
// caller turns that into an authored sentence naming the field to fill in — the same rule
// Q-SD/D applied to the start date, for the same reason.
//
// A genuine one-day trip is NOT that case: start == end is a valid inclusive span of 1, and it
// returns 1. "Computed 1" and "could not compute" are different answers and this module keeps
// them different.
//
// PURE: no DB, no React, no server runtime, no clock. Tested in dayPlanSpan.test.ts.

import { inclusiveDays } from "../pricing-range/dateRange";

/**
 * How many day rows a skeleton plan should have, or `null` when the booking does not say.
 *
 * @param totalNights nights summed from `snapshot.stays` (0 when there are no stays)
 * @param start       the resolved start date — already validated by the caller (`hasStartDate`)
 * @param endDate     the reservation's `end_date` column; anything unusable yields `null`
 *
 * Precedence: stays → the reservation's own date columns → refuse. Never throws.
 */
export function dayPlanDayCount(totalNights: number, start: string, endDate: unknown): number | null {
  const nights = Number(totalNights);
  // The stays win whenever they say anything at all. `> 0` and not `>= 0`, because "no stays" and
  // "stays totalling zero nights" arrive here as the same number and both mean "ask the dates
  // instead" — a stay of zero nights contributes no night to plan around either way.
  if (Number.isFinite(nights) && nights > 0) return Math.floor(nights) + 1;
  // ONE guard, not three. The first draft of this function wrapped the call in
  // `typeof endDate === "string" && isValidRange(...)` and then re-checked the result for null —
  // and mutation testing showed both of those outer layers were unreachable, because
  // `inclusiveDays` is already TOTAL: it parses both ends with the strict `parseUtcDate`, which
  // rejects non-strings, malformed dates and rolled-over ones like 2026-02-30, and it returns
  // null rather than a number for any span below one day, which covers a reversed range. Guards
  // no input can distinguish are not safety, they are three places for the rule to drift apart.
  //
  // Refused, not floored. See the module note above: a guessed 1 is indistinguishable on screen
  // from a computed 1, and it reaches the voucher either way.
  return inclusiveDays({ start, end: endDate as string });
}
