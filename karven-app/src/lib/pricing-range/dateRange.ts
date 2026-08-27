// S3b — pure UTC date-range helpers for HOTEL-derived sales-itinerary date ranges.
// PURE (no DB / DOM / IO). Vitest-friendly: no path aliases, no external imports.
// Boundary semantics: a DateRange is INCLUSIVE at both ends ('[]'); adjacency = one range
// ends the day BEFORE the next begins (matches daterange(.,.,'[]') used in the DB layer).

export interface DateRange {
  start: string; // 'YYYY-MM-DD' inclusive
  end: string;   // 'YYYY-MM-DD' inclusive
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Strict YYYY-MM-DD at UTC midnight; rejects malformed / rolled-over calendar dates. */
export function parseUtcDate(s: unknown): Date | null {
  if (typeof s !== "string" || !DATE_RE.test(s)) return null;
  const d = new Date(s + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10) === s ? d : null; // reject rollover (e.g. 2026-02-30)
}

export const isDateStr = (s: unknown): s is string => parseUtcDate(s) !== null;

/** Shift a YYYY-MM-DD by whole days (UTC). Null on invalid input. */
export function addDaysStr(s: string, days: number): string | null {
  const d = parseUtcDate(s);
  if (!d || !Number.isInteger(days)) return null;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const dayAfter = (s: string): string | null => addDaysStr(s, 1);
export const dayBefore = (s: string): string | null => addDaysStr(s, -1);

/** Whole days start->end inclusive ('[]'): end - start + 1. Null on invalid/negative span.
 *
 *  QUOTE-DATE-RANGE-NIGHTS-01 — THIS IS A DAY COUNT. IT IS NOT A NIGHT COUNT.
 *  A DateRange in this module is a span of DEPARTURE DATES inside the offer validity window,
 *  never a hotel stay. `departuresInRange` (mergeAdjacent.ts) enumerates exactly this many
 *  dates and the quote builder prices EVERY one of them, so 2026-09-10 -> 2026-09-12 really
 *  is 3 departures: the 10th, the 11th and the 12th. Removing the `+ 1` to make the end
 *  "check-out exclusive" would silently drop the LAST departure from every price scan and
 *  from the frozen per-range prices the owner office approves.
 *
 *  For LODGING nights - check-in inclusive, check-out exclusive - use `dateSpanNights` in
 *  lib/quote/duration.ts, which is end - start with no `+ 1`. The two helpers answer two
 *  different questions; neither is a fixed version of the other. */
export function inclusiveDays(r: DateRange): number | null {
  const a = parseUtcDate(r.start);
  const b = parseUtcDate(r.end);
  if (!a || !b) return null;
  const days = Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1;
  return days >= 1 ? days : null;
}

/** Valid range = both ends parse and start <= end (lexical compare is correct for YYYY-MM-DD). */
export function isValidRange(r: DateRange): boolean {
  return isDateStr(r.start) && isDateStr(r.end) && r.start <= r.end;
}

/** Adjacency: `a` ends the day BEFORE `b` begins (no shared day, no gap). */
export function areAdjacent(a: DateRange, b: DateRange): boolean {
  if (!isValidRange(a) || !isValidRange(b)) return false;
  return dayAfter(a.end) === b.start;
}

/** Inclusive overlap of two '[]' ranges. */
export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  if (!isValidRange(a) || !isValidRange(b)) return false;
  return a.start <= b.end && b.start <= a.end;
}

/** Does the range cover a single day (inclusive)? */
export function rangeCoversDay(r: DateRange, day: string): boolean {
  if (!isValidRange(r) || !isDateStr(day)) return false;
  return r.start <= day && day <= r.end;
}

/** Does `outer` fully contain `inner` (inclusive)? */
export function rangeContains(outer: DateRange, inner: DateRange): boolean {
  if (!isValidRange(outer) || !isValidRange(inner)) return false;
  return outer.start <= inner.start && inner.end <= outer.end;
}
