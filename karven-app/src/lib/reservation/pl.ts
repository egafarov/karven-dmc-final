// Reservation P&L helpers — PURE, no DB. Management P&L is always USD.
// fx is units-per-USD (USD:1, AZN:1.70, ...), same convention as the pricing engine.
// Tested in pl.test.ts.
//
// MONEYCURR-04 — CONTRACT CHANGE, deliberate and documented.
//
// THE RULE THAT WAS REMOVED. `costLineUSD` used to end in `?? 1`, and its own comment called that
// "unknown currency -> as-USD". It meant an amount whose currency has no rate on the booking's
// frozen FX table was divided by one and then counted as dollars. `zzz 30.00` entered a P&L as
// $30.00; so would a legitimate TRY cost line, because no snapshot in production carries a TRY
// rate. The number was not an approximation of the truth — it was a different currency's digits
// wearing a dollar sign.
//
// THE RULE THAT REPLACED IT. A row is translatable or it is not, and there is no third answer and
// no invented rate. `costLineUSD` now returns `null` for a row it cannot value, and the aggregate
// helpers return a `UsdTotal`: the translated USD subtotal, plus every untranslatable amount kept
// WHOLE, at face value, grouped by its own currency, counted. A total that omits money says so
// through `complete === false` instead of quietly absorbing it.
//
// WHY NULL AND NOT ZERO. Zero in a money column is a claim — that the line cost nothing. It is the
// same defect REVTIER02 removed from the revenue column, and it is not traded for the fallback it
// replaced.

import { legacyLargestTierUsd } from "./quotedRevenue";
import {
  EMPTY_USD_TOTAL, mergeUsdTotals, rowUSD, usdTotal,
  type UntranslatedBucket, type UsdTotal,
} from "../money/usdTotals";

export type FxTable = Record<string, number>;
export interface CostLine { amount: number; currency: string }

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Convert a cost line to USD, or `null` when its currency has no finite positive rate on `fx`
 *  (USD is 1 by definition, so it never needs one). NEVER falls back to a rate of 1. */
export const costLineUSD = (l: CostLine, fx: FxTable): number | null => rowUSD(l, fx);

/** Sum cost lines into a USD total that carries what it could NOT convert. */
export const sumCostUSD = (lines: CostLine[], fx: FxTable): UsdTotal => usdTotal(lines ?? [], fx);

/** REVTIER01 — SUPERSEDED, and kept only as the named legacy estimate.
 *
 *  This is the largest-pax tier, which is NOT the tier a partner agreed to. Reservation detail and
 *  the P&L report no longer call it: they call `quotedRevenue` in ./quotedRevenue, which answers
 *  from the tier recorded at conversion and refuses to guess when it cannot. This wrapper survives
 *  because a reservation converted before a tier could be recorded has no selected tier to be
 *  wrong about, and the value it produces is what those rows have always reported.
 *
 *  It DELEGATES rather than re-implements, so there is exactly one largest-pax rule in the app. */
export const quotedRevenueUSD = (snapshot: unknown): number => legacyLargestTierUsd(snapshot);

export interface PL { revenue: number; cost: number; commission: number; profit: number; complete: boolean }
/** Reservation P&L. Commissions (restaurant/shop/guide kickbacks) are operational INCOME:
 *  profit = revenue − cost + commission.
 *
 *  MONEYCURR-04 — `complete` travels WITH the profit rather than beside it. A profit computed from
 *  a cost total that left money out is arithmetically fine and factually provisional, and a screen
 *  that renders `pl.profit` without asking `pl.complete` is the failure this flag exists to make
 *  visible. It defaults to `true` so a caller with nothing to convert reads unchanged. */
export function reservationPL(revenueUSD: number, costUSD: number, commissionUSD = 0, complete = true): PL {
  const revenue = round2(revenueUSD), cost = round2(costUSD), commission = round2(commissionUSD);
  const profit = round2(revenue - cost + commission);
  return { revenue, cost, commission, profit, complete };
}

/* ---- supplier accounts payable (AP) ---- */
export interface CostRow { supplier_id: string | null; amount: number; currency: string; status?: string }
export interface PayRow { supplier_id?: string | null; amount: number; currency: string; voided?: boolean }
export interface SupplierBalance {
  key: string;
  /** Translated USD only. */
  cost: number; paid: number; balance: number;
  /** THIS supplier's own untranslatable money, at face value, grouped by currency. */
  buckets: UntranslatedBucket[];
  untranslatedRows: number;
  complete: boolean;
}

const keyOf = (id: string | null | undefined) => id ?? "unassigned";

/** MONEYCURR-04 — grouping helper. Each key accumulates its OWN two totals, so an untranslatable
 *  amount can never surface under a supplier or an office that did not incur it. The buckets are
 *  merged only within a key, never across keys. */
function groupTotals(
  keyed: readonly { key: string; side: "cost" | "paid"; row: CostLine }[],
  fx: FxTable,
): Map<string, { cost: UsdTotal; paid: UsdTotal }> {
  const rows = new Map<string, { cost: CostLine[]; paid: CostLine[] }>();
  for (const { key, side, row } of keyed) {
    const e = rows.get(key) ?? { cost: [], paid: [] };
    e[side].push(row);
    rows.set(key, e);
  }
  const out = new Map<string, { cost: UsdTotal; paid: UsdTotal }>();
  for (const [key, e] of rows) out.set(key, { cost: usdTotal(e.cost, fx), paid: usdTotal(e.paid, fx) });
  return out;
}

/** Per-supplier cost vs paid vs balance, all in USD. Cancelled costs & voided payments excluded.
 *  `balance` is the TRANSLATED difference; anything unconvertible is in `buckets`, not folded in. */
export function supplierBalances(costs: CostRow[], pays: PayRow[], fx: FxTable): SupplierBalance[] {
  const keyed = [
    ...(costs ?? []).filter((c) => c.status !== "cancelled").map((row) => ({ key: keyOf(row.supplier_id), side: "cost" as const, row })),
    ...(pays ?? []).filter((p) => !p.voided).map((row) => ({ key: keyOf(row.supplier_id), side: "paid" as const, row })),
  ];
  return [...groupTotals(keyed, fx).entries()].map(([key, e]) => {
    const both = mergeUsdTotals(e.cost, e.paid);
    return {
      key,
      cost: round2(e.cost.usd), paid: round2(e.paid.usd), balance: round2(e.cost.usd - e.paid.usd),
      buckets: both.buckets, untranslatedRows: both.untranslatedRows, complete: both.complete,
    };
  });
}

/* ---- supplier AP grouped by OPERATING office (co-work: each office's own payables) ---- */
export interface OfficeCostRow { office_id?: string | null; amount: number; currency: string; status?: string }
export interface OfficePayRow { office_id?: string | null; amount: number; currency: string; voided?: boolean }
export interface OfficeAP {
  officeId: string;
  cost: number; paid: number; ap: number;
  buckets: UntranslatedBucket[];
  untranslatedRows: number;
  complete: boolean;
}

/** Supplier cost vs paid vs outstanding AP per operating office (USD). Each cost line / supplier
 *  payment is attributed to its office_id (falling back to leadOfficeId). Lets a virtual office
 *  see its own supplier payables within a shared reservation. */
export function apByOffice(costs: OfficeCostRow[], pays: OfficePayRow[], fx: FxTable, leadOfficeId: string): OfficeAP[] {
  const keyed = [
    ...(costs ?? []).filter((c) => c.status !== "cancelled").map((row) => ({ key: row.office_id || leadOfficeId, side: "cost" as const, row })),
    ...(pays ?? []).filter((p) => !p.voided).map((row) => ({ key: row.office_id || leadOfficeId, side: "paid" as const, row })),
  ];
  return [...groupTotals(keyed, fx).entries()].map(([officeId, e]) => {
    const both = mergeUsdTotals(e.cost, e.paid);
    return {
      officeId,
      cost: round2(e.cost.usd), paid: round2(e.paid.usd), ap: round2(e.cost.usd - e.paid.usd),
      buckets: both.buckets, untranslatedRows: both.untranslatedRows, complete: both.complete,
    };
  });
}

/** Re-exported so a consumer of these helpers never has to reach past them for the empty case. */
export { EMPTY_USD_TOTAL };
export type { UsdTotal, UntranslatedBucket };
