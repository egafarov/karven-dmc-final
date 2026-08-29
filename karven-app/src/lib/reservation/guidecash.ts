// Guide cash-float rules — PURE, no DB. Tested in guidecash.test.ts.
// Cash a guide holds during a tour: advance (company→guide) and collection (on-site cash in)
// add to the hand; expense (cash paid) and return (guide→company) reduce it. A settled guide
// ends at 0. This is an operational cash ledger, separate from reservation P&L.
//
// MONEYCURR-04 — the `?? 1` fallback is gone. An entry whose currency has no rate on the booking's
// frozen FX table is no longer divided by one and added to a dollar figure; it is held out of the
// USD position and reported at face value, in its own currency, with a count.
//
// WHY THE BUCKETS CARRY THE AMOUNT AS RECORDED AND NOT THE SIGNED CONTRIBUTION. A cash float is a
// net position, so netting the buckets was the tempting choice: an 80 ZZZ advance and a 30 ZZZ
// return would read "ZZZ 50.00". It was rejected. The bucket is evidence of money the total could
// not account for, and "ZZZ 50.00" hides the fact that TWO entries were dropped and that one of
// them was a return. `untranslatedRows` and the face amounts together say exactly what is missing;
// a netted figure would be a small calculation performed on money we have just declared we cannot
// value, which is the habit this slice exists to break.

import { usdTotal, type UntranslatedBucket, type UsdTotal } from "../money/usdTotals";

export interface GuideCash {
  guide_name: string;
  kind: string;     // 'advance' | 'collection' | 'expense' | 'return'
  amount: number;
  currency: string;
}

export type FxTable = Record<string, number>; // units per USD

/** Signed contribution to the cash a guide is holding. */
export function cashSign(kind: string): number {
  return kind === "advance" || kind === "collection" ? 1 : -1; // expense / return reduce the hand
}

export interface GuideBalance {
  guide: string;
  /** Translated USD only — every figure below excludes the untranslatable entries. */
  advancesUSD: number; collectionsUSD: number; expensesUSD: number; returnsUSD: number; heldUSD: number;
  /** THIS guide's own untranslatable entries, at face value, grouped by currency. */
  buckets: UntranslatedBucket[];
  untranslatedRows: number;
  complete: boolean;
}

/** Per-guide cash position in USD. heldUSD ≈ 0 means settled; >0 the guide still holds company cash. */
export function guideBalances(list: GuideCash[], fx: FxTable): GuideBalance[] {
  const byGuide = new Map<string, GuideCash[]>();
  for (const e of list ?? []) {
    const g = e.guide_name?.trim() || "Guide";
    byGuide.set(g, [...(byGuide.get(g) ?? []), e]);
  }
  const round = (x: number) => Math.round(x * 100) / 100;
  return [...byGuide.entries()].map(([guide, entries]) => {
    // One total per guide answers the only question the buckets need: which entries could not be
    // valued, and in what currency. The per-kind figures are then summed over the SAME entries the
    // total translated, so a screen can never show a kind that includes money the total excluded.
    const total: UsdTotal = usdTotal(entries, fx);
    const b: GuideBalance = {
      guide,
      advancesUSD: 0, collectionsUSD: 0, expensesUSD: 0, returnsUSD: 0, heldUSD: 0,
      buckets: total.buckets, untranslatedRows: total.untranslatedRows, complete: total.complete,
    };
    for (const e of entries) {
      const one = usdTotal([e], fx);
      if (!one.complete) continue; // untranslatable: already in the buckets, never in a USD figure
      const usd = one.usd;
      if (e.kind === "advance") b.advancesUSD += usd;
      else if (e.kind === "collection") b.collectionsUSD += usd;
      else if (e.kind === "expense") b.expensesUSD += usd;
      else if (e.kind === "return") b.returnsUSD += usd;
      b.heldUSD += cashSign(e.kind) * usd;
    }
    return {
      ...b,
      advancesUSD: round(b.advancesUSD), collectionsUSD: round(b.collectionsUSD),
      expensesUSD: round(b.expensesUSD), returnsUSD: round(b.returnsUSD), heldUSD: round(b.heldUSD),
    };
  });
}
