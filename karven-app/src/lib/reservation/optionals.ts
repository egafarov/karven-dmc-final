// Optional-tour economics — PURE, no DB. Tested in optionals.test.ts.
// Per optional: sell = price_pp × pax (counted only when uptake reaches min_pax),
// cost = cost_pp × pax, guide/TL commissions are % of the SELL, and the DMC net profit =
// sell − cost − guide commission − TL commission. Channel (on_site vs operator_sold) decides
// whether the sell goes on the partner invoice, but the DMC net profit is the same either way.
//
// MONEYCURR-04 — an optional whose currency has no rate on the booking's frozen FX table no longer
// contributes its digits to five dollar figures. It is excluded from ALL of them and reported at
// face value.
//
// WHICH FIGURE THE BUCKET CARRIES, and why it is one and not five. Every optional produces five
// USD numbers, so five buckets per optional were possible and would have been unreadable. The
// bucket carries the optional's NET PROFIT, because that is the figure this module hands to the
// reservation P&L as operational income — the one that would otherwise have travelled furthest
// into a management total. The other four are excluded for the same optional and by the same rule;
// `complete === false` on the result is what says so, and the screens print it.

import { rateFor, type UntranslatedBucket } from "../money/usdTotals";

export interface OptionalTour {
  channel?: string; // "on_site" | "operator_sold"
  price_pp: number;
  cost_pp: number;
  currency: string;
  min_pax: number;
  pax: number;
  guide_pct: number;
  tl_pct: number;
}

export interface OptionalEcon {
  runs: boolean;      // uptake reached min_pax
  sell: number;
  cost: number;
  guideComm: number;
  tlComm: number;
  profit: number;     // DMC net, in the optional's own currency
}

const n = (x: unknown) => Number(x) || 0;
const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Economics for one optional, in its own currency. */
export function optionalEcon(o: OptionalTour): OptionalEcon {
  const pax = n(o.pax);
  const runs = pax > 0 && pax >= n(o.min_pax);
  const sell = runs ? n(o.price_pp) * pax : 0;
  const cost = runs ? n(o.cost_pp) * pax : 0;
  const guideComm = sell * (n(o.guide_pct) / 100);
  const tlComm = sell * (n(o.tl_pct) / 100);
  return { runs, sell, cost, guideComm, tlComm, profit: sell - cost - guideComm - tlComm };
}

export type FxTable = Record<string, number>; // units per USD

export interface OptionalsTotals {
  /** Translated USD only — every figure here excludes the untranslatable optionals. */
  sellUSD: number; costUSD: number; guideCommUSD: number; tlCommUSD: number; profitUSD: number;
  operatorSoldSellUSD: number; // sell that lands on the partner invoice
  /** Face-value NET PROFIT of each untranslatable optional, grouped by its own currency. */
  buckets: UntranslatedBucket[];
  untranslatedRows: number;
  complete: boolean;
}

/** Sum optionals across a reservation, converted to USD via the snapshot FX. */
export function optionalsTotals(list: OptionalTour[], fx: FxTable): OptionalsTotals {
  const t: OptionalsTotals = {
    sellUSD: 0, costUSD: 0, guideCommUSD: 0, tlCommUSD: 0, profitUSD: 0, operatorSoldSellUSD: 0,
    buckets: [], untranslatedRows: 0, complete: true,
  };
  const held = new Map<string, { amount: number; rows: number }>();
  for (const o of list ?? []) {
    const e = optionalEcon(o);
    const rate = rateFor(o.currency, fx);
    if (rate === null) {
      const ccy = String(o?.currency ?? "").trim().toUpperCase() || "(no currency)";
      const prev = held.get(ccy) ?? { amount: 0, rows: 0 };
      held.set(ccy, { amount: prev.amount + e.profit, rows: prev.rows + 1 });
      t.untranslatedRows += 1;
      continue;
    }
    t.sellUSD += e.sell / rate;
    t.costUSD += e.cost / rate;
    t.guideCommUSD += e.guideComm / rate;
    t.tlCommUSD += e.tlComm / rate;
    t.profitUSD += e.profit / rate;
    if (o.channel === "operator_sold") t.operatorSoldSellUSD += e.sell / rate;
  }
  t.buckets = [...held.entries()]
    .map(([currency, b]) => ({ currency, amount: round2(b.amount), rows: b.rows }))
    .sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0));
  t.complete = t.buckets.length === 0;
  return t;
}
