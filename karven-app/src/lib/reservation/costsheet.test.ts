import { describe, it, expect } from "vitest";
import { lineRecon, reconcileBySupplier, reconTotals, type CostLine } from "./costsheet";
import { sumCostUSD } from "./pl";

const fx = { USD: 1, AZN: 2 };
const L = (sup: string | null, expected: number, actual: number, cur = "USD", status = "pending", reason: string | null = null): CostLine =>
  ({ supplier_id: sup, expected_amount: expected, amount: actual, currency: cur, status, variance_reason: reason });

describe("cost-sheet reconciliation", () => {
  it("lineRecon: variance = actual − expected in USD", () => {
    expect(lineRecon(L("a", 100, 120), fx).varianceUSD).toBe(20);
    expect(lineRecon(L("a", 200, 180, "AZN"), fx).varianceUSD).toBe(-10); // (180−200)/2
  });

  it("reconcileBySupplier: groups and sums, skips cancelled", () => {
    const rows = reconcileBySupplier([
      L("a", 100, 120), L("a", 50, 50), L("b", 80, 100), L("b", 10, 10, "USD", "cancelled"),
    ], fx);
    const a = rows.find((r) => r.supplierId === "a")!;
    const b = rows.find((r) => r.supplierId === "b")!;
    expect(a.expectedUSD).toBe(150); expect(a.actualUSD).toBe(170); expect(a.varianceUSD).toBe(20); expect(a.lines).toBe(2);
    expect(b.expectedUSD).toBe(80); expect(b.actualUSD).toBe(100); expect(b.lines).toBe(1); // cancelled excluded
  });

  it("reconTotals: totals + counts unexplained variances", () => {
    const t = reconTotals([
      L("a", 100, 120),                                   // variance 20, no reason → unexplained
      L("b", 80, 100, "USD", "pending", "rate_change"),    // variance 20, explained
      L("c", 50, 50),                                      // no variance
    ], fx);
    expect(t.expectedUSD).toBe(230);
    expect(t.actualUSD).toBe(270);
    expect(t.varianceUSD).toBe(40);
    expect(t.unexplained).toBe(1);
  });
});

describe("ALPHA-003 — reconciliation reconciles to the penny with the P&L / AP (round-then-sum)", () => {
  const fx3 = { USD: 1, AZN: 1.7 };
  // Multi-currency "Unassigned"-style lines that expose round-then-sum vs sum-then-round:
  //   sum-then-round((28+35+40+60+15+15+15+6)/1.7) = round(125.882) = 125.88
  //   round-then-sum(each /1.7 rounded to cents)    = 125.87  ← the basis the P&L & AP use
  const azn = [28, 35, 40, 60, 15, 15, 15, 6];
  const lines: CostLine[] = azn.map((a) => L(null, a, a, "AZN"));

  it("reconTotals.actualUSD rounds per line (round-then-sum) and equals pl.ts sumCostUSD", () => {
    const t = reconTotals(lines, fx3);
    const plCost = sumCostUSD(lines.map((l) => ({ amount: l.amount, currency: l.currency })), fx3);
    expect(t.actualUSD).toBe(125.87);
    // MONEYCURR-04 — `sumCostUSD` now answers with the whole total, not a bare number. The claim
    // this test owns is unchanged and is now stated against the translated figure: reconciliation
    // and the P&L still agree to the penny, on the same round-then-sum basis.
    expect(t.actualUSD).toBe(plCost.usd); // reconciliation total == P&L supplier cost, to the penny
    expect(plCost.complete).toBe(true);
  });

  it("reconcileBySupplier actual total for the group matches too (no 1-cent drift)", () => {
    const unassigned = reconcileBySupplier(lines, fx3).find((r) => r.supplierId === "unassigned")!;
    expect(unassigned.actualUSD).toBe(125.87);
  });
});
