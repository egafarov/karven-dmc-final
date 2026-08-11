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
  /** When the row was written. IMMUTABLE — 0078's `reservation_hold_biu` trigger restores
   *  `old.created_at` on every update — which is what makes it usable as an ordering key at all.
   *  Compared as a string: PostgREST renders `timestamptz` as ISO-8601 at a fixed `+00:00`
   *  offset, so lexicographic order is chronological order. */
  readonly created_at?: string | null;
}

/** Shown when a hold carries no stay dates at all. Deliberately not blank: an empty cell reads as
 *  a rendering fault, an em dash reads as "nobody has written this down yet". */
export const STAY_UNKNOWN = "—";

/**
 * HHR-01 — WHICH check-in is the check-out being judged against?
 *
 * The existing-row inversion guard compared the date being blurred with the OTHER date as the
 * SERVER last sent it (`h.check_in` / `h.check_out`). That is the wrong half of a pair the
 * operator is editing in front of us. Both boxes are uncontrolled, both commit on blur, and a
 * refresh takes a beat to land — so a stay retyped in one pass ("move it a week later": set
 * check-in to the 20th, then check-out to the 22nd) is judged against dates that are no longer on
 * the screen. The guard therefore passed pairs it exists to stop, the write went out, and the
 * server refused it the only way it could: by throwing — which in production is a digest, not a
 * red sentence. That is the alpha's "validation missing / not blocking, no authored red refusal,
 * invalid dates silently accepted visually", in one mechanism.
 *
 * This is the rule for reading the sibling box, kept pure so it is EXECUTED in tests rather than
 * trusted in a 2000-line client file. `onScreen` is what that input currently shows;
 * `undefined` — and only `undefined` — means there is no such box (server render, a row whose
 * stay cell is read-only), in which case the stored value is the best truth available. An empty
 * string is NOT missing: it means the operator has cleared that half, and a half-written stay
 * cannot be inverted.
 */
export function currentStayValue(
  onScreen: string | null | undefined, stored: string | null | undefined,
): string | null {
  if (onScreen === undefined) return stored ?? null;
  return onScreen === null || onScreen === "" ? null : onScreen;
}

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

/** NIT-1 (Revisor, PR #120) — ordinary `<` / `>`, never `localeCompare`.
 *
 *  Every key this comparator handles is a MACHINE string: an ISO date, an ISO timestamp, a UUID.
 *  Locale collation is built for human text — it may treat punctuation as ignorable and it varies
 *  with the runtime's locale data — so it is the wrong instrument for all of them, and code-unit
 *  order is the right one.
 *
 *  It becomes a real risk, not just a wrong instrument, on `created_at`: PostgREST renders
 *  `timestamptz` with as many fractional digits as the value needs, so "…:00.5+00:00" and
 *  "…:00.45+00:00" differ in WIDTH, and a collation that skips the dot would compare "5" against
 *  "45". The date keys are fixed-width `YYYY-MM-DD`, where the two agree — which is exactly why
 *  switching them costs nothing and is proved to change no order in holdSeedStayDr2.test.ts. */
const cmpKey = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** THE ORDERING RULE: check_in, then check_out, then release_date, then created_at, then id.
 *
 *  check_in first because that is the order the group travels in — the one thing the list is for.
 *  check_out second so two hotels sharing a check-in day (a split arrival) still read in the order
 *  they end. release_date only third: it is the hotel's deadline for giving rooms back, it is set
 *  per hotel, and using it as the primary key is what made Baku 10–11 / Sheki 11–12 come out
 *  backwards.
 *
 *  created_at fourth, and it is the one that matters for a FRESHLY SEEDED reservation.
 *  `createDefaultHolds` writes one row per snapshot stay, every one of them with NO stay dates and
 *  with the SAME suggested release date — so all three keys above tie and whatever comes next is
 *  the whole order. A `gen_random_uuid()` id is random, so the route came out shuffled on exactly
 *  the screen this module exists to put in route order. Insertion time is not random: it is the
 *  order somebody wrote the itinerary down in.
 *
 *  HONEST LIMIT, so the next reader does not over-trust this key: PostgreSQL's `now()` is the
 *  TRANSACTION timestamp, and `createDefaultHolds` inserts its rows in ONE multi-row insert, so
 *  that batch shares an identical `created_at` and still falls through to the id below. This key
 *  fixes holds added one at a time — each its own transaction, each its own timestamp — and is
 *  neutral, never worse, for the seeded batch. Recovering route order INSIDE one batch would mean
 *  writing an explicit ordinal in the seeder, i.e. changing hold WRITE logic, which is out of
 *  scope here and is recorded as a follow-up rather than smuggled in.
 *
 *  id stays LAST so the comparator remains a TOTAL order: two rows equal on all four keys still
 *  compare deterministically, and the list cannot reshuffle under the operator between refreshes. */
export function compareHoldsByStay(
  a: HoldStayFields & { id?: string }, b: HoldStayFields & { id?: string },
): number {
  return cmpKey(key(a.check_in), key(b.check_in))
    || cmpKey(key(a.check_out), key(b.check_out))
    || cmpKey(key(a.release_date), key(b.release_date))
    || cmpKey(key(a.created_at), key(b.created_at))
    || cmpKey(String(a.id ?? ""), String(b.id ?? ""));
}

/** Same rule, applied to a list, without mutating the caller's array. */
export function sortHoldsByStay<T extends HoldStayFields & { id?: string }>(holds: readonly T[]): T[] {
  return [...holds].sort(compareHoldsByStay);
}
