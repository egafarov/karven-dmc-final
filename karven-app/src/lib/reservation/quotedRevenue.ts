// REVTIER01 — WHICH QUOTED TIER IS THIS RESERVATION'S REVENUE?
//
// THE DEFECT, proven against production. `quotedRevenueUSD(snapshot)` picked the row with the
// LARGEST `pax` and multiplied it by that row's `sell`. A quotation offers several commercial pax
// tiers; conversion records the ONE the partner agreed to. Reservation detail and the P&L report
// both showed the largest tier regardless. Measured on live TEST data: of the 41 reservations whose
// revenue comes from this helper, 10 carry a selected tier and 6 of those displayed a different
// number — 148,288.40 USD shown against 118,288.24 USD actually sold, an overstatement of
// 30,000.16 USD (~25%).
//
// THE UNIT, proven from the pricing engine rather than assumed (lib/pricing/engine):
//   · `netCost(t, i)` is documented and implemented as the net cost PER PAYING PERSON for a tier,
//     with group costs, transport and the whole FOC/tour-leader cost DIVIDED BY `t.pax`;
//   · `sellLocal` adds the tier markup to that per-paying-person figure; `sell` is the same number
//     in USD.
// So `results[i].pax` is the PAYING pax and `results[i].sell` is the price PER PAYING PERSON.
//
//   REVENUE = pax × sell
//
// FOC is therefore neither added nor subtracted: free places are already paid for inside `sell`,
// spread across the paying pax. `pax - foc` would double-count the discount and understate the
// sale; `pax + foc` would invoice people who travel free. This is the whole FOC question, answered
// by the engine, and §3 of the test file executes it rather than restating it.
//
// WHAT IDENTIFIES THE SELECTED ROW, and this is the uncomfortable part of the discovery.
// Conversion (lib/reservation/truth.buildTruthOnConvert) persists `selected_tier_pax`,
// `selected_tier_label` and `selected_tier_foc` — but NOT the tier's index. And the label is built
// from pax and FOC alone: `tierOptionsFromSnapshot` reads `results[i].label`, a key that does not
// exist in any stored snapshot (the per-row qualifier that IS stored is `note`). So the label
// carries no information the pax does not already carry, and cannot break a tie.
//
// Live data makes that concrete: 42 of the 45 quote-based snapshots contain at least one REPEATED
// pax value, and in every one of those 42 groups the repeated rows differ in both `sell` and
// `note`. Today no selected tier lands on a repeated value — all 10 resolve to exactly one row —
// but the next one might. So this module refuses rather than guesses, which is the rule the slice
// was given: never silently substitute another tier.

export interface QuotedResultRow { pax?: unknown; sell?: unknown; note?: unknown }

/** What the reservation persisted at conversion, reduced to the ONLY field that can identify a
 *  row. `selected_tier_label` and `selected_tier_foc` are deliberately not parameters: the label is
 *  built from pax and FOC alone (see the header), so it can neither identify a row the pax cannot
 *  nor break a tie the pax cannot; and FOC is already inside `sell`. A signature that accepted them
 *  would imply they were consulted. Null means NO tier was selected — a real, deliberate state. */
export type SelectedTierPax = number | null | undefined;

export type QuotedRevenue =
  /** A tier was selected and resolved to exactly one row. The honest number. */
  | { kind: "selected_tier"; usd: number; pax: number; sell: number }
  /** A tier was selected but the snapshot cannot confirm which row it is. NO number is invented. */
  | { kind: "unavailable"; reason: "tier_not_in_snapshot" | "tier_ambiguous" }
  /** No tier was selected at conversion. Carries the pre-existing largest-tier ESTIMATE so the
   *  finance report keeps the numbers it has always had — named, not silent. See the header of
   *  `legacyLargestTierUsd` for why this slice does not turn 31 live rows into "unknown". */
  | { kind: "legacy_no_tier"; usd: number }
  /** Nothing priced to read at all: a direct reservation, or an empty/malformed results array. */
  | { kind: "no_results"; usd: 0 };

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;
/** A number, or null. `null`, `undefined` and "" are rejected EXPLICITLY: `Number(null)` is 0 and
 *  `Number("")` is 0, so a row carrying no price would otherwise read as a sale worth nothing —
 *  which is a claim, and the wrong one. Absent is not zero. */
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** The priced rows of a snapshot, tolerant of anything that is not one. */
export function resultRows(snapshot: unknown): QuotedResultRow[] {
  const rows = (snapshot as { results?: unknown } | null | undefined)?.results;
  if (!Array.isArray(rows)) return [];
  return rows.filter((r): r is QuotedResultRow => !!r && typeof r === "object" && !Array.isArray(r));
}

/** pax × sell for one row, or null when either half is not a usable number. */
export function rowRevenueUsd(row: QuotedResultRow): number | null {
  const pax = num(row.pax);
  const sell = num(row.sell);
  if (pax === null || sell === null) return null;
  return round2(pax * sell);
}

/** THE PRE-EXISTING BEHAVIOUR, kept under its own name so nobody has to guess what it is.
 *
 *  WHY IT SURVIVES AT ALL. 31 of the 41 live quote-based reservations were converted before a tier
 *  could be recorded, or with none chosen. For those there is NO selected tier to be wrong about —
 *  the defect this slice fixes does not apply to them. Turning them into "revenue unknown" would
 *  not be a bug fix: `revenue` is consumed as a plain number by the P&L totals, the by-office and
 *  by-month summaries, the profit line and TWO role-gated CSV exports whose column contracts are
 *  pinned. That is a financial-reporting decision for the owner, made with the numbers in front of
 *  him, not one to take inside an implementation slice — so this slice leaves those figures exactly
 *  where they were and reports the choice instead.
 *
 *  It is no longer SILENT, which was the real complaint: the reservation screen now names it as the
 *  largest quoted tier with no tier selected, rather than presenting it as the agreed sale. */
export function legacyLargestTierUsd(snapshot: unknown): number {
  const usable = resultRows(snapshot)
    .map((r) => ({ pax: num(r.pax), usd: rowRevenueUsd(r) }))
    .filter((r): r is { pax: number; usd: number } => r.pax !== null && r.usd !== null);
  if (!usable.length) return 0;
  return usable.reduce((a, b) => (b.pax > a.pax ? b : a)).usd;
}

/** THE CANONICAL ANSWER. One function, used by the reservation screen and by the report, so the
 *  two can never quote different revenue for the same booking.
 *
 *  Deterministic on every input this slice found in production or could construct:
 *    · a tier was selected and exactly one row carries that pax  → that row, pax × sell;
 *    · a tier was selected and NO row carries that pax           → unavailable (never substituted);
 *    · a tier was selected and SEVERAL rows carry that pax       → unavailable (never guessed);
 *    · no tier was selected                                      → the named legacy estimate;
 *    · nothing usable to read                                    → zero.
 *
 *  It reads only its arguments: no database, no clock, no live rates. A later supplier-cost change
 *  cannot move it, which is the business rule it exists to keep. */
export function quotedRevenue(snapshot: unknown, selectedTierPax: SelectedTierPax): QuotedRevenue {
  const rows = resultRows(snapshot);

  // ABSENCE IS CHECKED BEFORE COERCION, on purpose: `Number(null)` is 0, not NaN, so coercing
  // first would read "no tier was selected" as "the operator chose the 0-pax tier" and send every
  // legacy reservation down the exact-match path to be refused. A null column means no tier.
  if (selectedTierPax === null || selectedTierPax === undefined) {
    return rows.length ? { kind: "legacy_no_tier", usd: legacyLargestTierUsd(snapshot) } : { kind: "no_results", usd: 0 };
  }
  const selected = num(selectedTierPax);
  if (selected === null) return { kind: "unavailable", reason: "tier_not_in_snapshot" };

  // A tier WAS selected. From here on, an answer is either exact or withheld.
  const matches = rows.filter((r) => num(r.pax) === selected);
  if (matches.length === 0) return { kind: "unavailable", reason: "tier_not_in_snapshot" };
  if (matches.length > 1) return { kind: "unavailable", reason: "tier_ambiguous" };
  const usd = rowRevenueUsd(matches[0]);
  // The row exists but its own numbers are junk — that is still "cannot confirm", never a zero
  // dressed up as a sale.
  if (usd === null) return { kind: "unavailable", reason: "tier_not_in_snapshot" };
  return { kind: "selected_tier", usd, pax: selected, sell: num(matches[0].sell) as number };
}

/** The number a total may add. `unavailable` contributes NOTHING — it is not a zero-value sale,
 *  and callers that need to say so use `isRevenueUnavailable` to render it as such. */
export function quotedRevenueUsd(r: QuotedRevenue): number {
  return r.kind === "unavailable" ? 0 : r.usd;
}

export const isRevenueUnavailable = (r: QuotedRevenue): boolean => r.kind === "unavailable";

/* ── WHAT THE OPERATOR READS. Authored sentences; no field names, no codes. ────────────────── */

// REVTIER02 — these are now COMPLETE sentences, printed verbatim beside the figure, because the
// screen used to introduce them with "from …" and a state is not a source: "from largest quoted
// tier" reads as a fact about where an agreed price came from, when it is in truth an estimate
// nobody agreed to. Each sentence now names its own state first. The calculation above is
// untouched — only what the operator is told about its answer changed.
export const REVENUE_SOURCE_SELECTED_TIER = "Confirmed from selected quotation tier";
export const REVENUE_SOURCE_LEGACY =
  "Estimate from largest quoted tier — no tier was recorded at conversion";
export const REVENUE_SOURCE_TIER_MISSING =
  "Revenue unavailable — the tier agreed at conversion is no longer in this quotation";
export const REVENUE_SOURCE_TIER_AMBIGUOUS =
  "Revenue unavailable — this quotation offers more than one tier of that size";
export const REVENUE_SOURCE_NO_RESULTS =
  "Estimate from the quotation — no priced tier was recorded";

/** The one sentence the reservation screen prints beside the revenue figure. */
export function quotedRevenueSource(r: QuotedRevenue): string {
  switch (r.kind) {
    case "selected_tier": return REVENUE_SOURCE_SELECTED_TIER;
    case "legacy_no_tier": return REVENUE_SOURCE_LEGACY;
    case "no_results": return REVENUE_SOURCE_NO_RESULTS;
    case "unavailable": return r.reason === "tier_ambiguous" ? REVENUE_SOURCE_TIER_AMBIGUOUS : REVENUE_SOURCE_TIER_MISSING;
  }
}
