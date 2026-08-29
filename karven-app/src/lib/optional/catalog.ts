// Optional-catalogue economics — PURE, no DB. Tested in catalog.test.ts.
// FX = units-per-USD (same convention as the pricing engine: toUSD = amount / fx[cur]).
//
// MONEYCURR-04 — the `?? 1` fallback is gone from this file too. A catalogue cost line in a
// currency the rate table does not carry is no longer added to the per-person cost as though it
// were dollars; it is held out and reported at face value.
//
// CATALOG_FX IS KEPT, AND HERE IS WHY IT IS NOT THE SAME DEFECT. `?? 1` invented a rate — it
// asserted that one unit of an unknown currency is one dollar, which is never true and is not even
// an estimate. CATALOG_FX asserts real reference rates for six named currencies and is used only
// where no booking exists yet to supply a frozen table; the moment a catalogue optional is picked
// into a reservation, the reservation's own FX is used instead (see lib/reservation/optionalPick,
// which refuses to convert across currencies at all rather than freeze today's rate into a cost).
// The screen labels these figures as indicative. Replacing that reference table with per-tenant
// configured rates is a real improvement and a product decision — it is NOT this slice, and it is
// recorded here rather than performed.

import { rateFor, type UntranslatedBucket } from "../money/usdTotals";

export type CostBasis = "pp" | "group";
export interface CostLine { amount: number; basis: CostBasis; currency: string }
export type CommKind = "pct" | "fixed";

// reasonable default reference rates (units per USD); the real per-reservation FX is used when applied.
export const CATALOG_FX: Record<string, number> = { USD: 1, EUR: 0.92, AZN: 1.7, GEL: 2.7, AMD: 387, TRY: 32 };

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;
const normCcy = (c: unknown): string => String(c ?? "").trim().toUpperCase() || "(no currency)";

export interface CostPP {
  /** Translated USD only. */
  usd: number;
  /** Face-value cost lines the rate table could not value, grouped by currency. */
  buckets: UntranslatedBucket[];
  untranslatedRows: number;
  complete: boolean;
}

/** Cost per paying person: per-person lines + per-group lines split across pax.
 *  Untranslatable lines are excluded from `usd` and reported in `buckets` at face value — a
 *  group-basis line is bucketed at its FULL amount, not divided by pax, because dividing money we
 *  have declined to value is exactly the kind of quiet arithmetic this slice removes. */
export function costPP(costs: CostLine[], pax: number, fx: Record<string, number> = CATALOG_FX): CostPP {
  let pp = 0, grp = 0;
  const held = new Map<string, { amount: number; rows: number }>();
  let rows = 0;
  for (const l of costs ?? []) {
    const rate = rateFor(l.currency, fx);
    if (rate === null) {
      const ccy = normCcy(l.currency);
      const prev = held.get(ccy) ?? { amount: 0, rows: 0 };
      held.set(ccy, { amount: prev.amount + (Number(l.amount) || 0), rows: prev.rows + 1 });
      rows += 1;
      continue;
    }
    const u = (Number(l.amount) || 0) / rate;
    if (l.basis === "pp") pp += u; else grp += u;
  }
  const p = Number(pax) || 0;
  const buckets = [...held.entries()]
    .map(([currency, b]) => ({ currency, amount: round2(b.amount), rows: b.rows }))
    .sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0));
  return { usd: pp + (p > 0 ? grp / p : 0), buckets, untranslatedRows: rows, complete: rows === 0 };
}

export const commVal = (kind: CommKind, val: number, price: number): number => (kind === "pct" ? price * (Number(val) || 0) / 100 : (Number(val) || 0));

export interface OptEcon { price_pp: number; guide_kind: CommKind; guide_val: number; tl_kind: CommKind; tl_val: number; op_kind: CommKind; op_val: number }

export interface OptionalPL {
  revenue: number;
  /** Translated cost lines only. */
  cost: number;
  comm: number;
  /** `null` when a cost line could not be valued — a margin computed against a partial cost is a
   *  margin that looks decided and is not, which is the same failure the catalogue pick warnings
   *  were built to prevent. */
  net: number | null;
  operatorComm: number;
  buckets: UntranslatedBucket[];
  untranslatedRows: number;
  complete: boolean;
}

/** Live P/L per person. On-site = guide collects (operator commission NOT applied, off-invoice).
 *  Operator-sold = on the partner invoice, operator commission deducted from our revenue. */
export function optionalPL(opt: OptEcon, costs: CostLine[], pax: number, channel: "onsite" | "operator", override = 0, fx: Record<string, number> = CATALOG_FX): OptionalPL {
  const effPrice = (Number(override) || 0) > 0 ? Number(override) : (Number(opt.price_pp) || 0);
  const g = commVal(opt.guide_kind, opt.guide_val, effPrice);
  const t = commVal(opt.tl_kind, opt.tl_val, effPrice);
  const op = commVal(opt.op_kind, opt.op_val, effPrice);
  const onsite = channel !== "operator";
  const revenue = effPrice - (onsite ? 0 : op);
  const c = costPP(costs, pax, fx);
  const comm = g + t;                       // guide + TL paid out of the sale in both channels
  const r2 = (x: number) => Math.round(x * 100) / 100;
  return {
    revenue: r2(revenue), cost: r2(c.usd), comm: r2(comm),
    net: c.complete ? r2(revenue - c.usd - comm) : null,
    operatorComm: r2(op),
    buckets: c.buckets, untranslatedRows: c.untranslatedRows, complete: c.complete,
  };
}
