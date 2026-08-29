// REVTIER02 — THREE STATES, BECAUSE A REPORT THAT ADDS UP IS NOT THE SAME AS A REPORT THAT IS TRUE.
//
// REVTIER01 made the reservation screen answer from the tier the partner agreed to, and made it
// say "Revenue not shown" when that tier cannot be resolved. The REPORT did not get the same
// answer: it called `quotedRevenueUsd()`, which turns an unresolvable tier into the NUMBER ZERO,
// and that zero then flowed into the row, the grand total, the by-office, by-month and by-partner
// summaries and all five CSV exports. A booking whose revenue nobody knows was reported as a
// booking worth nothing — and a legacy largest-tier ESTIMATE was reported in the same column, in
// the same typeface, as revenue actually agreed with a partner.
//
// The owner's decision, implemented here as one vocabulary both screens and every export share:
//   confirmed        the selected tier resolves uniquely — this is agreed revenue;
//   legacy_estimate  no tier was recorded at conversion — the historical largest-tier estimate is
//                    preserved, subtotalled separately, and NEVER called confirmed or agreed;
//   unavailable      a tier was recorded but cannot be uniquely and validly resolved — no number
//                    is displayed, it enters NEITHER subtotal, and it is counted and flagged.
//
// PURE: no database, no clock, no React. The only import is a TYPE.

import type { QuotedRevenue } from "../reservation/quotedRevenue";

export type RevenueState = "confirmed" | "legacy_estimate" | "unavailable";

/* ── what the operator reads ─────────────────────────────────────────────────────────────────
   Short labels for a table cell and a CSV column; the long sentences live beside the figure on
   the reservation screen. No field names, no enum spellings, no codes. */

export const REVENUE_BASIS_CONFIRMED = "Confirmed";
export const REVENUE_BASIS_ESTIMATE = "Estimate";
export const REVENUE_BASIS_UNAVAILABLE = "Unavailable";
/** The one label a COMBINED figure may carry. A combined total that does not say this is the
 *  defect: it presents an estimate as though it were agreed revenue. */
export const REVENUE_BASIS_COMBINED = "Includes estimates";

export const REVENUE_BASIS_LABEL: Record<RevenueState, string> = {
  confirmed: REVENUE_BASIS_CONFIRMED,
  legacy_estimate: REVENUE_BASIS_ESTIMATE,
  unavailable: REVENUE_BASIS_UNAVAILABLE,
};

export const revenueBasisLabel = (s: RevenueState): string => REVENUE_BASIS_LABEL[s];

/** The state of a QUOTED revenue, from the approved calculation's own answer.
 *
 *  `no_results` is a legacy_estimate and not an "unavailable": there is no tier recorded to be
 *  unresolvable, and the figure the screen has always shown for such a reservation is zero. It is
 *  therefore preserved, in the estimate bucket, where a zero cannot be mistaken for agreed revenue.
 *  Calling it unavailable would move money between buckets on a reservation this slice never
 *  looked at, which is not this slice's decision to take. */
export function quotedRevenueState(r: QuotedRevenue): RevenueState {
  switch (r.kind) {
    case "selected_tier": return "confirmed";
    case "legacy_no_tier": return "legacy_estimate";
    case "no_results": return "legacy_estimate";
    case "unavailable": return "unavailable";
  }
}

/* ── the split every total in the app goes through ───────────────────────────────────────────── */

/** One already-computed report row, as the reports page and the summaries see it.
 *  `revenue` and `profit` are NULL — never 0 — when the state is `unavailable`: a number that
 *  exists is a number that can be added by accident. */
export interface StatedRow {
  revenueState?: RevenueState;
  revenue: number | null;
  profit?: number | null;
}

/** Total rule for a row that predates this slice: a row carrying no state and a numeric revenue
 *  is confirmed (that was the whole world before REVTIER01), and a null revenue is unavailable.
 *  Documented and tested rather than implicit — but the reports page passes the state explicitly
 *  on EVERY row, which is pinned, so this fallback is a safety net and not a working path. */
export function stateOf(r: StatedRow): RevenueState {
  if (r.revenueState) return r.revenueState;
  return r.revenue === null ? "unavailable" : "confirmed";
}

export interface StateTotals {
  /** agreed revenue — the only figure that may be called confirmed */
  confirmedRevenue: number;
  /** the preserved historical largest-tier estimate, kept apart from it */
  estimateRevenue: number;
  /** confirmed + estimate. Only ever displayed beside BOTH components, and always labelled. */
  revenue: number;
  confirmedProfit: number;
  estimateProfit: number;
  profit: number;
  /** rows that contribute no money to either bucket, and are counted instead of hidden */
  unavailableCount: number;
}

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** THE ONE PLACE MONEY IS ADDED UP IN A REPORT. Every total on the screen and in every export
 *  comes through here, so no summary can quietly disagree with another about what a booking is
 *  worth — and an `unavailable` row can never enter a sum, because its money is null and its
 *  state is checked before any addition happens. */
export function totalsByState(rows: readonly StatedRow[]): StateTotals {
  let confirmedRevenue = 0, estimateRevenue = 0, confirmedProfit = 0, estimateProfit = 0, unavailableCount = 0;
  for (const r of rows) {
    const state = stateOf(r);
    if (state === "unavailable") { unavailableCount += 1; continue; }
    const rev = typeof r.revenue === "number" ? r.revenue : 0;
    const pro = typeof r.profit === "number" ? r.profit : 0;
    if (state === "confirmed") { confirmedRevenue += rev; confirmedProfit += pro; }
    else { estimateRevenue += rev; estimateProfit += pro; }
  }
  return {
    confirmedRevenue: round2(confirmedRevenue),
    estimateRevenue: round2(estimateRevenue),
    revenue: round2(confirmedRevenue + estimateRevenue),
    confirmedProfit: round2(confirmedProfit),
    estimateProfit: round2(estimateProfit),
    profit: round2(confirmedProfit + estimateProfit),
    unavailableCount,
  };
}

/** What the screen prints in a money cell that has no money. Never "0", never "—" on its own:
 *  a dash reads as nothing owed, and zero reads as a sale worth nothing. */
export const REVENUE_CELL_UNAVAILABLE = "Not shown";
export const PROFIT_CELL_UNAVAILABLE = "Not calculated";

/** The line the report prints when some rows could not be resolved. Plural-correct, because an
 *  operator who reads "1 reservations" stops trusting the rest of the page. */
export function unavailableNotice(count: number): string {
  return count === 1
    ? "1 reservation has no revenue to report — the tier agreed at conversion cannot be resolved. It is excluded from every total."
    : `${count} reservations have no revenue to report — the tier agreed at conversion cannot be resolved. They are excluded from every total.`;
}
