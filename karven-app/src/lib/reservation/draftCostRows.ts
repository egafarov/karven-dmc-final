// PFR-AC2 — THE RULES A DRAFTED COST LINE IS BUILT FROM, PURE AND THEREFORE EXECUTABLE.
//
// WHY THIS MODULE EXISTS AT ALL. `createDefaultCostLines` is "use server" and imports through
// "@/…", so this repo's vitest cannot import it: every claim about it has to be pinned by reading
// source as text. That is acceptable for wiring. It is NOT acceptable for arithmetic on a money
// screen — "the amount is the sum of (single + suppl) over the stay's nights, rounded to cents" is
// a statement that should be RUN against real inputs, not matched as a string. So the rules move
// here, unchanged in behaviour, and the action calls them. There is still exactly ONE cost
// calculator; it simply lives where it can be tested.
//
// SCOPE, AND WHY IT IS NOT A BOOLEAN. PFR-AC2 auto-creates HOTEL cost lines on quote conversion
// (owner decision 2026-08-11) and deliberately leaves meals, entrances, transport, combos,
// optionals and anything derived from `results[]` alone — see the PFR-AC1 discovery for why each
// of those is unsafe or impossible from the frozen snapshot. The manual "Draft from quotation"
// button keeps drafting everything. Two callers, two scopes, one builder.
//
// THE TOP-UP RULE, AND THE TRADE IT MAKES. Before this slice the drafter refused outright when the
// reservation had ANY cost line. That was right when the only caller was a button on an empty
// table; it is wrong the moment conversion pre-fills the hotel rows, because the button that
// drafts the REST is only rendered when the table is empty — the operator would be left typing
// every meal and entrance by hand, which is the opposite of what the automation is for.
//
// So a candidate row is dropped when its CATEGORY already has a line on the reservation. Coarse,
// on purpose: matching per row would need a durable identity that `reservation_cost` does not
// have, and the only available proxy — the generated description — stops matching the moment an
// operator edits it, which on a money screen produces a DUPLICATE. A category can never
// half-match. The cost is that a manually added restaurant line suppresses the quotation's other
// restaurant lines; the benefit is that no press of this button can ever double a cost. On a
// money screen that is the right way round, and it is the same instinct as the fail-closed probe
// below: when unsure, write nothing.
//
// PURE: no React, no DB, no server runtime, no clock.

/** One night of a stay, as the frozen quotation snapshot stores it. */
export interface DraftNight { stayIndex: number; cur: string; single: number; suppl: number }

/** Which line types a caller wants built. */
export type DraftCostScope = "all" | "hotel";

/** Rounded to cents. `reservation_cost.amount` is numeric(14,2) with a `>= 0` CHECK (0035), so an
 *  unrounded or negative value is a hard database refusal rather than a cosmetic problem. */
const cents = (x: number): number => {
  const v = Math.round((Number(x) || 0) * 100) / 100;
  return v > 0 ? v : 0;
};

/** The nights belonging to one stay, in snapshot order. */
export function nightsOfStay(nights: readonly DraftNight[], index: number): DraftNight[] {
  return (nights ?? []).filter((n) => Number(n?.stayIndex) === index);
}

/** ONE DOUBLE ROOM for the whole stay — unchanged from what the drafter has always written.
 *  Deliberately NOT scaled by pax or by a room count: the booked room mix is not known at
 *  conversion, inventing one would put a fabricated number on the cost sheet, and the description
 *  says "set rooms" precisely because a human has to. */
export function hotelCostAmount(nights: readonly DraftNight[], index: number): number {
  return cents(nightsOfStay(nights, index)
    .reduce((sum, n) => sum + ((Number(n.single) || 0) + (Number(n.suppl) || 0)), 0));
}

/** The stay's own currency, frozen at quotation time. Never undefined: an empty currency would be
 *  stored as the column default and silently re-price the line in the wrong money. */
export function hotelCostCurrency(nights: readonly DraftNight[], index: number): string {
  const first = nightsOfStay(nights, index)[0];
  const cur = String(first?.cur ?? "").trim();
  return cur === "" ? "USD" : cur;
}

/** What the operator reads in the cost table. Keeps the wording the drafter has always used —
 *  including "set rooms", which is the instruction that makes the one-room amount honest — and
 *  adds the state the row is actually in. A drafted line is NOT an agreement with the hotel, and
 *  after PFR-AC2 it can appear without anybody pressing anything, so the row has to say so itself. */
export function hotelCostDescription(hotelName: unknown, nights: unknown): string {
  const name = String(hotelName ?? "").trim() || "Hotel";
  const n = Math.max(0, Math.floor(Number(nights) || 0));
  return `Accommodation — ${name} (${n} nts, 1 DBL room — set rooms) — DRAFT, not confirmed`;
}

/** The sentence in the row's `note`. The description is a table cell and has to stay short; this
 *  is where the full warning lives, and it names the four things a human must check before money
 *  moves. */
export const HOTEL_DRAFT_NOTE =
  "Drafted from the quotation this booking was built from. Nothing here is agreed with the hotel — "
  + "check the supplier, the amount, the currency and the dates before paying.";

/** ISO calendar date, or nothing. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The stay's check-in, used as the line's service date.
 *
 *  `snapshot.checkIns` is a SEPARATE array that runs parallel to `stays`, with exactly one entry
 *  per stay in stays order — the alignment is documented and relied on by the sales itinerary, the
 *  guide sheet, the voucher and the hold seeder (lib/reservation/holdSeedStay). This reads the
 *  same way and refuses to guess: anything that is not a real ISO date at that exact index is
 *  `null`, because a wrong service date on a cost line is worse than no service date. */
export function hotelCostDate(checkIns: unknown, index: number): string | null {
  if (!Array.isArray(checkIns)) return null;
  if (!Number.isInteger(index) || index < 0 || index >= checkIns.length) return null;
  const raw = String(checkIns[index] ?? "").trim();
  if (!ISO_DATE.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw ? null : raw;
}

/** THE TOP-UP RULE. Drop every candidate whose category already has a line on this reservation.
 *  See the module header for why the key is the category and not the row. */
export function withoutFilledCategories<T extends { category: string }>(
  candidates: readonly T[], filled: readonly string[],
): T[] {
  const taken = new Set((filled ?? []).map((c) => String(c ?? "")));
  return (candidates ?? []).filter((r) => !taken.has(String(r.category)));
}

/** WHICH of the three authored answers this run reached — total over the two counts, so the
 *  drafter cannot report "already has cost lines" at an operator whose snapshot was simply empty
 *  (the exact confusion PFR-E1-D existed to remove, preserved here under the top-up rule).
 *
 *    candidates 0            → the snapshot built nothing at all
 *    candidates > 0, left 0  → everything it could build is already on the reservation
 *    left > 0                → rows were written
 */
export function draftDecisionKind(candidates: number, remaining: number): "seeded" | "already_has_cost_lines" | "no_cost_lines_to_draft" {
  if (!(Number(candidates) > 0)) return "no_cost_lines_to_draft";
  if (!(Number(remaining) > 0)) return "already_has_cost_lines";
  return "seeded";
}
