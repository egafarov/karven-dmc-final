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

export interface PL { revenue: number; cost: number; profit: number; marginPct: number }
export function reservationPL(revenueUSD: number, costUSD: number): PL {
  const revenue = round2(revenueUSD), cost = round2(costUSD);
  const profit = round2(revenue - cost);
  return { revenue, cost, profit, marginPct: revenue > 0 ? round2((profit / revenue) * 100) : 0 };
}
