// Cost-sheet reconciliation — PURE, no DB. Tested in costsheet.test.ts.
// Expected = the cost we sold/calculated; Actual = what the supplier really charged.
// Variance = actual − expected (USD, at the booking's FX), explained by a reason code.
//
// MONEYCURR-04 — a line whose currency has no rate on the booking's frozen FX table no longer
// reconciles against itself at a rate of one. Expected, actual and variance are all `null` for
// that line, and the totals it belongs to exclude it and say so.
//
// WHY THE VARIANCE IS NULL AND NOT ZERO. Expected and actual share one currency on a cost line, so
// an untranslatable line used to produce expected = actual = face value and a variance of exactly
// 0.00 — a line that looked perfectly reconciled precisely because neither side could be valued.
// That is worse than a gap: it is a clean bill of health issued to money nobody priced. A null
// variance is an admission, and the screen prints "Not translated" where the figure would go.
//
// The bucket carries the ACTUAL amount, at face value: actual is what the supplier really charged
// and what feeds the cost total, so it is the figure a reader needs to see held out. `unexplained`
// counts only translated lines — an untranslatable line has no variance to leave unexplained, and
// counting it there would blame a data-quality rule for an FX gap.

import { rateFor, type UntranslatedBucket } from "../money/usdTotals";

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

export interface LineRecon {
  /** `null` when the line's currency has no finite positive rate — never 0, never face value. */
  expectedUSD: number | null;
  actualUSD: number | null;
  varianceUSD: number | null;
  translated: boolean;
  /** The line's own currency, normalised — what the bucket is grouped under. */
  currency: string;
}

const normCcy = (c: unknown): string => String(c ?? "").trim().toUpperCase() || "(no currency)";

export function lineRecon(l: CostLine, fx: FxTable): LineRecon {
  const rate = rateFor(l?.currency, fx);
  if (rate === null) {
    return { expectedUSD: null, actualUSD: null, varianceUSD: null, translated: false, currency: normCcy(l?.currency) };
  }
  const expectedUSD = round2((Number(l.expected_amount) || 0) / rate);
  const actualUSD = round2((Number(l.amount) || 0) / rate);
  return {
    expectedUSD, actualUSD,
    varianceUSD: Math.round((actualUSD - expectedUSD) * 100) / 100,
    translated: true, currency: normCcy(l?.currency),
  };
}

/** Collects the face-value ACTUAL of every untranslatable line, grouped by currency, in a
 *  deterministic (alphabetical) order — the same order the shared money model uses. */
class Untranslated {
  private held = new Map<string, { amount: number; rows: number }>();
  rows = 0;
  add(l: CostLine, r: LineRecon) {
    const prev = this.held.get(r.currency) ?? { amount: 0, rows: 0 };
    this.held.set(r.currency, { amount: prev.amount + (Number(l.amount) || 0), rows: prev.rows + 1 });
    this.rows += 1;
  }
  buckets(): UntranslatedBucket[] {
    return [...this.held.entries()]
      .map(([currency, b]) => ({ currency, amount: round2(b.amount), rows: b.rows }))
      .sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0));
  }
}

export interface SupplierRecon {
  supplierId: string;
  /** Translated lines only. */
  expectedUSD: number; actualUSD: number; varianceUSD: number; lines: number;
  buckets: UntranslatedBucket[];
  untranslatedRows: number;
  complete: boolean;
}
/** Reconcile non-cancelled cost lines grouped by supplier (USD). */
export function reconcileBySupplier(lines: CostLine[], fx: FxTable): SupplierRecon[] {
  const m = new Map<string, { s: SupplierRecon; u: Untranslated }>();
  for (const l of lines ?? []) {
    if (l.status === "cancelled") continue;
    const key = l.supplier_id ?? "unassigned";
    const cur = m.get(key) ?? {
      s: { supplierId: key, expectedUSD: 0, actualUSD: 0, varianceUSD: 0, lines: 0, buckets: [], untranslatedRows: 0, complete: true },
      u: new Untranslated(),
    };
    const r = lineRecon(l, fx);
    if (!r.translated) cur.u.add(l, r);
    else {
      cur.s.expectedUSD += r.expectedUSD as number;
      cur.s.actualUSD += r.actualUSD as number;
      cur.s.varianceUSD += r.varianceUSD as number;
      cur.s.lines += 1;
    }
    m.set(key, cur);
  }
  return [...m.values()].map(({ s, u }) => ({
    ...s,
    expectedUSD: Math.round(s.expectedUSD * 100) / 100,
    actualUSD: Math.round(s.actualUSD * 100) / 100,
    varianceUSD: Math.round(s.varianceUSD * 100) / 100,
    buckets: u.buckets(), untranslatedRows: u.rows, complete: u.rows === 0,
  }));
}

export interface ReconTotals {
  expectedUSD: number; actualUSD: number; varianceUSD: number; unexplained: number;
  buckets: UntranslatedBucket[];
  untranslatedRows: number;
  complete: boolean;
}
/** Totals + count of lines with a non-zero variance but no reason given (data-quality check). */
export function reconTotals(lines: CostLine[], fx: FxTable): ReconTotals {
  let expectedUSD = 0, actualUSD = 0, unexplained = 0;
  const u = new Untranslated();
  for (const l of lines ?? []) {
    if (l.status === "cancelled") continue;
    const r = lineRecon(l, fx);
    if (!r.translated) { u.add(l, r); continue; }
    expectedUSD += r.expectedUSD as number; actualUSD += r.actualUSD as number;
    if (Math.abs(r.varianceUSD as number) >= 0.01 && (!l.variance_reason || l.variance_reason === "none")) unexplained += 1;
  }
  return {
    expectedUSD: Math.round(expectedUSD * 100) / 100,
    actualUSD: Math.round(actualUSD * 100) / 100,
    varianceUSD: Math.round((actualUSD - expectedUSD) * 100) / 100,
    unexplained,
    buckets: u.buckets(), untranslatedRows: u.rows, complete: u.rows === 0,
  };
}
