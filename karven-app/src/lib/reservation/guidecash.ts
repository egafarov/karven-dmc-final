// Guide cash-float rules — PURE, no DB. Tested in guidecash.test.ts.
// Cash a guide holds during a tour: advance (company→guide) and collection (on-site cash in)
// add to the hand; expense (cash paid) and return (guide→company) reduce it. A settled guide
// ends at 0. This is an operational cash ledger, separate from reservation P&L.

export interface GuideCash {
  guide_name: string;
  kind: string;     // 'advance' | 'collection' | 'expense' | 'return'
  amount: number;
  currency: string;
}

export type FxTable = Record<string, number>; // units per USD
const toUSD = (amt: number, cur: string, fx: FxTable) => (Number(amt) || 0) / (fx[cur] ?? 1);

/** Signed contribution to the cash a guide is holding. */
export function cashSign(kind: string): number {
  return kind === "advance" || kind === "collection" ? 1 : -1; // expense / return reduce the hand
}

export interface GuideBalance { guide: string; advancesUSD: number; collectionsUSD: number; expensesUSD: number; returnsUSD: number; heldUSD: number }

/** Per-guide cash position in USD. heldUSD ≈ 0 means settled; >0 the guide still holds company cash. */
export function guideBalances(list: GuideCash[], fx: FxTable): GuideBalance[] {
  const m = new Map<string, GuideBalance>();
  for (const e of list) {
    const g = e.guide_name?.trim() || "Guide";
    const cur = m.get(g) ?? { guide: g, advancesUSD: 0, collectionsUSD: 0, expensesUSD: 0, returnsUSD: 0, heldUSD: 0 };
    const usd = toUSD(e.amount, e.currency, fx);
    if (e.kind === "advance") cur.advancesUSD += usd;
    else if (e.kind === "collection") cur.collectionsUSD += usd;
    else if (e.kind === "expense") cur.expensesUSD += usd;
    else if (e.kind === "return") cur.returnsUSD += usd;
    cur.heldUSD += cashSign(e.kind) * usd;
    m.set(g, cur);
  }
  const round = (x: number) => Math.round(x * 100) / 100;
  return [...m.values()].map((b) => ({
    guide: b.guide,
    advancesUSD: round(b.advancesUSD), collectionsUSD: round(b.collectionsUSD),
    expensesUSD: round(b.expensesUSD), returnsUSD: round(b.returnsUSD), heldUSD: round(b.heldUSD),
  }));
}
