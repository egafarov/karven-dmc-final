// Reservation P&L helpers — PURE, no DB. Management P&L is always USD.
// fx is units-per-USD (USD:1, AZN:1.70, ...), same convention as the pricing engine.
// Tested in pl.test.ts.

import { legacyLargestTierUsd } from "./quotedRevenue";

export type FxTable = Record<string, number>;
export interface CostLine { amount: number; currency: string }

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Convert a cost line to USD (divide by units-per-USD; unknown currency -> as-USD). */
export const costLineUSD = (l: CostLine, fx: FxTable): number =>
  round2((Number(l.amount) || 0) / (fx[l.currency] ?? 1));

export const sumCostUSD = (lines: CostLine[], fx: FxTable): number =>
  round2((lines ?? []).reduce((s, l) => s + costLineUSD(l, fx), 0));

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

export interface PL { revenue: number; cost: number; commission: number; profit: number }
/** Reservation P&L. Commissions (restaurant/shop/guide kickbacks) are operational INCOME:
 *  profit = revenue − cost + commission. */
export function reservationPL(revenueUSD: number, costUSD: number, commissionUSD = 0): PL {
  const revenue = round2(revenueUSD), cost = round2(costUSD), commission = round2(commissionUSD);
  const profit = round2(revenue - cost + commission);
  return { revenue, cost, commission, profit };
}

/* ---- supplier accounts payable (AP) ---- */
export interface CostRow { supplier_id: string | null; amount: number; currency: string; status?: string }
export interface PayRow { supplier_id?: string | null; amount: number; currency: string; voided?: boolean }
export interface SupplierBalance { key: string; cost: number; paid: number; balance: number }

const keyOf = (id: string | null | undefined) => id ?? "unassigned";

/** Per-supplier cost vs paid vs balance, all in USD. Cancelled costs & voided payments excluded. */
export function supplierBalances(costs: CostRow[], pays: PayRow[], fx: FxTable): SupplierBalance[] {
  const m = new Map<string, { cost: number; paid: number }>();
  const bump = (k: string, f: "cost" | "paid", v: number) => {
    const e = m.get(k) ?? { cost: 0, paid: 0 };
    e[f] += v; m.set(k, e);
  };
  for (const c of costs ?? []) if (c.status !== "cancelled") bump(keyOf(c.supplier_id), "cost", costLineUSD(c, fx));
  for (const p of pays ?? []) if (!p.voided) bump(keyOf(p.supplier_id), "paid", costLineUSD(p, fx));
  return [...m.entries()].map(([key, e]) => ({ key, cost: round2(e.cost), paid: round2(e.paid), balance: round2(e.cost - e.paid) }));
}

/* ---- supplier AP grouped by OPERATING office (co-work: each office's own payables) ---- */
export interface OfficeCostRow { office_id?: string | null; amount: number; currency: string; status?: string }
export interface OfficePayRow { office_id?: string | null; amount: number; currency: string; voided?: boolean }
export interface OfficeAP { officeId: string; cost: number; paid: number; ap: number }

/** Supplier cost vs paid vs outstanding AP per operating office (USD). Each cost line / supplier
 *  payment is attributed to its office_id (falling back to leadOfficeId). Lets a virtual office
 *  see its own supplier payables within a shared reservation. */
export function apByOffice(costs: OfficeCostRow[], pays: OfficePayRow[], fx: FxTable, leadOfficeId: string): OfficeAP[] {
  const m = new Map<string, { cost: number; paid: number }>();
  const bump = (k: string, f: "cost" | "paid", v: number) => { const e = m.get(k) ?? { cost: 0, paid: 0 }; e[f] += v; m.set(k, e); };
  for (const c of costs ?? []) if (c.status !== "cancelled") bump(c.office_id || leadOfficeId, "cost", costLineUSD(c, fx));
  for (const p of pays ?? []) if (!p.voided) bump(p.office_id || leadOfficeId, "paid", costLineUSD(p, fx));
  return [...m.entries()].map(([officeId, e]) => ({ officeId, cost: round2(e.cost), paid: round2(e.paid), ap: round2(e.cost - e.paid) }));
}
