// Cost-sheet reconciliation — PURE, no DB. Tested in costsheet.test.ts.
// Expected = the cost we sold/calculated; Actual = what the supplier really charged.
// Variance = actual − expected (USD, at the booking's FX), explained by a reason code.

export const VARIANCE_REASONS = [
  "none", "rate_change", "extra_service", "fewer_pax", "more_pax",
  "fx_change", "supplier_change", "calc_error", "other",
] as const;
export type VarianceReason = (typeof VARIANCE_REASONS)[number];

export const REASON_LABEL: Record<string, string> = {
  none: "—", rate_change: "Rate change", extra_service: "Extra service", fewer_pax: "Fewer pax",
  more_pax: "More pax", fx_change: "FX change", supplier_change: "Supplier change",
  calc_error: "Calc error", other: "Other",
};

export interface CostLine {
  supplier_id: string | null;
  expected_amount: number;
  amount: number;          // actual
  currency: string;
  status: string;
  variance_reason?: string | null;
}

export type FxTable = Record<string, number>; // units per USD
// ALPHA-003: round EACH line to USD cents (identical basis to lib/reservation/pl.ts costLineUSD),
// so reconcileBySupplier / reconTotals become round-then-sum and reconcile to the penny with the
// P&L supplier cost and the supplier AP — instead of drifting ~1 cent on a sum-then-round basis.
// The reconciliation is a display / data-quality view; no invoice/payment/sell figure changes.
const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;
const toUSD = (amt: number, cur: string, fx: FxTable) => round2((Number(amt) || 0) / (fx[cur] ?? 1));

export interface LineRecon { expectedUSD: number; actualUSD: number; varianceUSD: number }
export function lineRecon(l: CostLine, fx: FxTable): LineRecon {
  const expectedUSD = toUSD(l.expected_amount, l.currency, fx);
  const actualUSD = toUSD(l.amount, l.currency, fx);
  return { expectedUSD, actualUSD, varianceUSD: Math.round((actualUSD - expectedUSD) * 100) / 100 };
}

export interface SupplierRecon { supplierId: string; expectedUSD: number; actualUSD: number; varianceUSD: number; lines: number }
/** Reconcile non-cancelled cost lines grouped by supplier (USD). */
export function reconcileBySupplier(lines: CostLine[], fx: FxTable): SupplierRecon[] {
  const m = new Map<string, SupplierRecon>();
  for (const l of lines) {
    if (l.status === "cancelled") continue;
    const key = l.supplier_id ?? "unassigned";
    const cur = m.get(key) ?? { supplierId: key, expectedUSD: 0, actualUSD: 0, varianceUSD: 0, lines: 0 };
    const r = lineRecon(l, fx);
    cur.expectedUSD += r.expectedUSD; cur.actualUSD += r.actualUSD; cur.varianceUSD += r.varianceUSD; cur.lines += 1;
    m.set(key, cur);
  }
  return [...m.values()].map((s) => ({
    ...s,
    expectedUSD: Math.round(s.expectedUSD * 100) / 100,
    actualUSD: Math.round(s.actualUSD * 100) / 100,
    varianceUSD: Math.round(s.varianceUSD * 100) / 100,
  }));
}

export interface ReconTotals { expectedUSD: number; actualUSD: number; varianceUSD: number; unexplained: number }
/** Totals + count of lines with a non-zero variance but no reason given (data-quality check). */
export function reconTotals(lines: CostLine[], fx: FxTable): ReconTotals {
  let expectedUSD = 0, actualUSD = 0, unexplained = 0;
  for (const l of lines) {
    if (l.status === "cancelled") continue;
    const r = lineRecon(l, fx);
    expectedUSD += r.expectedUSD; actualUSD += r.actualUSD;
    if (Math.abs(r.varianceUSD) >= 0.01 && (!l.variance_reason || l.variance_reason === "none")) unexplained += 1;
  }
  return {
    expectedUSD: Math.round(expectedUSD * 100) / 100,
    actualUSD: Math.round(actualUSD * 100) / 100,
    varianceUSD: Math.round((actualUSD - expectedUSD) * 100) / 100,
    unexplained,
  };
}
