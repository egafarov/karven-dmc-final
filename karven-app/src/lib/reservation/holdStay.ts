// DR-1 — HOTELS & NIGHTS. The stay a hold actually covers, said out loud.
//
// `reservation_hold.check_in` / `check_out` have existed since migration 0078, are written by
// addHold, are patchable through updateHold's `edit` matrix, and are validated by
// holdGuards.parseStayDates (0078's own CHECK: check_out is null or check_in is null or
// check_out >= check_in). Everything was in place except the part the operator can see: the
// reservation screen never rendered them, `/holds` never even selected them, and both ordered
// holds by RELEASE DATE — the deadline for giving rooms back, which has nothing to do with the
// order the group actually travels in.
//
// On a split stay that is the whole problem. Baku 10–11 and Sheki 11–12 are one itinerary read
// top to bottom, but their release deadlines are set by two different hotels and can easily be
// equal, or inverted, so the list showed the second night first and the operator had to hold the
// route in their head. This module supplies the two pure pieces that fix it: how a stay is
// WRITTEN, and how holds are ORDERED.
//
// PURE: no React, no DB, no server runtime. Dates are ISO `YYYY-MM-DD` or null.

/** A hold, as far as ordering and the stay label are concerned. */
export interface HoldStayFields {
  readonly check_in?: string | null;
  readonly check_out?: string | null;
  readonly release_date?: string | null;
}

/** Shown when a hold carries no stay dates at all. Deliberately not blank: an empty cell reads as
 *  a rendering fault, an em dash reads as "nobody has written this down yet". */
export const STAY_UNKNOWN = "—";

/** Compact day-month, e.g. "10 Sep". Year is dropped because every hold on one reservation sits in
 *  the same trip; the full ISO value stays available on the inputs and in the cell's title. */
function dayMonth(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mon = MONTHS[Number(m[2]) - 1];
  return mon ? `${Number(m[3])} ${mon}` : iso;
}

/** The operator-facing stay, e.g. "10 Sep → 12 Sep". A half-written stay is shown as half-written
 *  rather than guessed: "10 Sep → ?" says exactly what is missing, which is what makes it get
 *  filled in. Never invents a check-out from a night count — this module counts nothing. */
export function stayLabel(h: HoldStayFields): string {
  const ci = (h.check_in ?? "").trim();
  const co = (h.check_out ?? "").trim();
  if (!ci && !co) return STAY_UNKNOWN;
  if (ci && !co) return `${dayMonth(ci)} → ?`;
  if (!ci && co) return `? → ${dayMonth(co)}`;
  return `${dayMonth(ci)} → ${dayMonth(co)}`;
}

/** Nights covered by a stay, or null when either end is missing. Reported, never assumed — a hold
 *  with no dates has an unknown number of nights, not zero. Board basis and pax are out of scope. */
export function stayNights(h: HoldStayFields): number | null {
  const ci = (h.check_in ?? "").trim();
  const co = (h.check_out ?? "").trim();
  if (!ci || !co) return null;
  const a = Date.parse(`${ci}T00:00:00Z`), b = Date.parse(`${co}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const n = Math.round((b - a) / 86_400_000);
  return n >= 0 ? n : null;
}

/** Undated holds sort LAST, not first. A blank string would sort before every real date and put
 *  the rows nobody has filled in at the top of the itinerary. */
const LAST = "9999-99-99";
const key = (v: string | null | undefined) => (v ?? "").trim() || LAST;

/** THE ORDERING RULE: check_in, then check_out, then release_date, then a stable id tiebreak.
 *
 *  check_in first because that is the order the group travels in — the one thing the list is for.
 *  check_out second so two hotels sharing a check-in day (a split arrival) still read in the order
 *  they end. release_date only third: it is the hotel's deadline for giving rooms back, it is set
 *  per hotel, and using it as the primary key is what made Baku 10–11 / Sheki 11–12 come out
 *  backwards. The id tiebreak keeps the order stable across renders for rows that match on all
 *  three, so a list does not reshuffle under the operator between refreshes. */
export function compareHoldsByStay(
  a: HoldStayFields & { id?: string }, b: HoldStayFields & { id?: string },
): number {
  return key(a.check_in).localeCompare(key(b.check_in))
    || key(a.check_out).localeCompare(key(b.check_out))
    || key(a.release_date).localeCompare(key(b.release_date))
    || String(a.id ?? "").localeCompare(String(b.id ?? ""));
}

/** Same rule, applied to a list, without mutating the caller's array. */
export function sortHoldsByStay<T extends HoldStayFields & { id?: string }>(holds: readonly T[]): T[] {
  return [...holds].sort(compareHoldsByStay);
}
