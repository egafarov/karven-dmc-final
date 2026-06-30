// Optional-catalogue economics — PURE, no DB. Tested in catalog.test.ts.
// FX = units-per-USD (same convention as the pricing engine: toUSD = amount / fx[cur]).

export type CostBasis = "pp" | "group";
export interface CostLine { amount: number; basis: CostBasis; currency: string }
export type CommKind = "pct" | "fixed";

// reasonable default reference rates (units per USD); the real per-reservation FX is used when applied.
export const CATALOG_FX: Record<string, number> = { USD: 1, EUR: 0.92, AZN: 1.7, GEL: 2.7, AMD: 387, TRY: 32 };

const toUSD = (amount: number, currency: string, fx: Record<string, number>) => (Number(amount) || 0) / (fx[currency] ?? 1);

/** Cost per paying person: per-person lines + per-group lines split across pax. */
export function costPP(costs: CostLine[], pax: number, fx: Record<string, number> = CATALOG_FX): number {
  let pp = 0, grp = 0;
  for (const l of costs ?? []) { const u = toUSD(l.amount, l.currency, fx); if (l.basis === "pp") pp += u; else grp += u; }
  const p = Number(pax) || 0;
  return pp + (p > 0 ? grp / p : 0);
}

export const commVal = (kind: CommKind, val: number, price: number): number => (kind === "pct" ? price * (Number(val) || 0) / 100 : (Number(val) || 0));

export interface OptEcon { price_pp: number; guide_kind: CommKind; guide_val: number; tl_kind: CommKind; tl_val: number; op_kind: CommKind; op_val: number }

/** Live P/L per person. On-site = guide collects (operator commission NOT applied, off-invoice).
 *  Operator-sold = on the partner invoice, operator commission deducted from our revenue. */
export function optionalPL(opt: OptEcon, costs: CostLine[], pax: number, channel: "onsite" | "operator", override = 0, fx: Record<string, number> = CATALOG_FX) {
  const effPrice = (Number(override) || 0) > 0 ? Number(override) : (Number(opt.price_pp) || 0);
  const g = commVal(opt.guide_kind, opt.guide_val, effPrice);
  const t = commVal(opt.tl_kind, opt.tl_val, effPrice);
  const op = commVal(opt.op_kind, opt.op_val, effPrice);
  const onsite = channel !== "operator";
  const revenue = effPrice - (onsite ? 0 : op);
  const cost = costPP(costs, pax, fx);
  const comm = g + t;                       // guide + TL paid out of the sale in both channels
  const r2 = (x: number) => Math.round(x * 100) / 100;
  return { revenue: r2(revenue), cost: r2(cost), comm: r2(comm), net: r2(revenue - cost - comm), operatorComm: r2(op) };
}
