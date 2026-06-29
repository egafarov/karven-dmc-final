// Optional-tour economics — PURE, no DB. Tested in optionals.test.ts.
// Per optional: sell = price_pp × pax (counted only when uptake reaches min_pax),
// cost = cost_pp × pax, guide/TL commissions are % of the SELL, and the DMC net profit =
// sell − cost − guide commission − TL commission. Channel (on_site vs operator_sold) decides
// whether the sell goes on the partner invoice, but the DMC net profit is the same either way.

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
const toUSD = (amt: number, cur: string, fx: FxTable) => amt / (fx[cur] ?? 1);

export interface OptionalsTotals {
  sellUSD: number; costUSD: number; guideCommUSD: number; tlCommUSD: number; profitUSD: number;
  operatorSoldSellUSD: number; // sell that lands on the partner invoice
}

/** Sum optionals across a reservation, converted to USD via the snapshot FX. */
export function optionalsTotals(list: OptionalTour[], fx: FxTable): OptionalsTotals {
  const t: OptionalsTotals = { sellUSD: 0, costUSD: 0, guideCommUSD: 0, tlCommUSD: 0, profitUSD: 0, operatorSoldSellUSD: 0 };
  for (const o of list) {
    const e = optionalEcon(o);
    t.sellUSD += toUSD(e.sell, o.currency, fx);
    t.costUSD += toUSD(e.cost, o.currency, fx);
    t.guideCommUSD += toUSD(e.guideComm, o.currency, fx);
    t.tlCommUSD += toUSD(e.tlComm, o.currency, fx);
    t.profitUSD += toUSD(e.profit, o.currency, fx);
    if (o.channel === "operator_sold") t.operatorSoldSellUSD += toUSD(e.sell, o.currency, fx);
  }
  return t;
}
