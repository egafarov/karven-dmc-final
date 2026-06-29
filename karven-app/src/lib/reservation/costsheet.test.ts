import { describe, it, expect } from "vitest";
import { lineRecon, reconcileBySupplier, reconTotals, type CostLine } from "./costsheet";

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
