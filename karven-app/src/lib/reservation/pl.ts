// Reservation P&L helpers — PURE, no DB. Management P&L is always USD.
// fx is units-per-USD (USD:1, AZN:1.70, ...), same convention as the pricing engine.
// Tested in pl.test.ts.

export type FxTable = Record<string, number>;
export interface CostLine { amount: number; currency: string }

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Convert a cost line to USD (divide by units-per-USD; unknown currency -> as-USD). */
export const costLineUSD = (l: CostLine, fx: FxTable): number =>
  round2((Number(l.amount) || 0) / (fx[l.currency] ?? 1));

export const sumCostUSD = (lines: CostLine[], fx: FxTable): number =>
  round2((lines ?? []).reduce((s, l) => s + costLineUSD(l, fx), 0));

/** Quoted revenue (USD) = the largest-pax tier's pax × selling price (the likely booked size). */
export function quotedRevenueUSD(snapshot: unknown): number {
  const results = (snapshot as { results?: { pax: number; sell: number }[] } | null)?.results;
  if (!results?.length) return 0;
  const top = results.reduce((a, b) => (b.pax > a.pax ? b : a));
  return round2((Number(top.pax) || 0) * (Number(top.sell) || 0));
}

export interface PL { revenue: number; cost: number; commission: number; profit: number; marginPct: number }
/** Reservation P&L. Commissions (restaurant/shop/guide kickbacks) are operational INCOME:
 *  profit = revenue − cost + commission. */
export function reservationPL(revenueUSD: number, costUSD: number, commissionUSD = 0): PL {
  const revenue = round2(revenueUSD), cost = round2(costUSD), commission = round2(commissionUSD);
  const profit = round2(revenue - cost + commission);
  return { revenue, cost, commission, profit, marginPct: revenue > 0 ? round2((profit / revenue) * 100) : 0 };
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
