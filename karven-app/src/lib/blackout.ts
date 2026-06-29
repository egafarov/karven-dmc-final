// Blackout-calendar rules — PURE, no DB. Tested in blackout.test.ts.
// A blackout applies to a tour when the blackout period overlaps the tour's date range.

export interface Blackout {
  country: string;
  city: string | null;
  name: string;
  kind: string;        // 'hard' | 'warning'
  from_date: string;   // ISO yyyy-mm-dd
  to_date: string;
  note?: string | null;
}

/** Inclusive overlap of two ISO date ranges (lexical compare works for yyyy-mm-dd). */
export function rangesOverlap(aFrom: string, aTo: string, bFrom: string, bTo: string): boolean {
  if (!aFrom || !aTo || !bFrom || !bTo) return false;
  return aFrom <= bTo && bFrom <= aTo;
}

/** Blackouts that overlap a tour's [from,to], hard ones first, then by start date. */
export function blackoutsForRange(list: Blackout[], from: string | null | undefined, to: string | null | undefined): Blackout[] {
  if (!from || !to) return [];
  return list
    .filter((b) => rangesOverlap(b.from_date, b.to_date, from, to))
    .sort((a, b) => (a.kind === b.kind ? a.from_date.localeCompare(b.from_date) : a.kind === "hard" ? -1 : 1));
}

export const hasHardBlackout = (list: Blackout[]): boolean => list.some((b) => b.kind === "hard");

/** A short label e.g. "Azerbaijan · Baku" or just "Azerbaijan". */
export const blackoutPlace = (b: Blackout): string => (b.city?.trim() ? `${b.country} · ${b.city}` : b.country);
