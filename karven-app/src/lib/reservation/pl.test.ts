import { describe, it, expect } from "vitest";
import { costLineUSD, sumCostUSD, quotedRevenueUSD, reservationPL, supplierBalances } from "./pl";

const fx = { USD: 1, AZN: 1.7, GEL: 2.7 };

describe("cost conversion to USD", () => {
  it("divides by units-per-USD", () => {
    expect(costLineUSD({ amount: 170, currency: "AZN" }, fx)).toBe(100);
    expect(costLineUSD({ amount: 270, currency: "GEL" }, fx)).toBe(100);
    expect(costLineUSD({ amount: 100, currency: "USD" }, fx)).toBe(100);
  });
  it("unknown currency treated as USD (1:1)", () => {
    expect(costLineUSD({ amount: 50, currency: "XXX" }, fx)).toBe(50);
  });
  it("sums lines in mixed currencies", () => {
    expect(sumCostUSD([{ amount: 170, currency: "AZN" }, { amount: 100, currency: "USD" }], fx)).toBe(200);
  });
});

describe("quotedRevenueUSD", () => {
  it("uses the largest-pax tier pax × sell", () => {
    expect(quotedRevenueUSD({ results: [{ pax: 10, sell: 720 }, { pax: 40, sell: 658 }] })).toBe(26320);
  });
  it("zero when no results", () => {
    expect(quotedRevenueUSD(null)).toBe(0);
    expect(quotedRevenueUSD({})).toBe(0);
  });
});

describe("reservationPL", () => {
  it("profit and margin", () => {
    expect(reservationPL(26320, 20000)).toEqual({ revenue: 26320, cost: 20000, commission: 0, profit: 6320, marginPct: 24.01 });
  });
  it("commissions add to profit (operational income)", () => {
    expect(reservationPL(26320, 20000, 650)).toEqual({ revenue: 26320, cost: 20000, commission: 650, profit: 6970, marginPct: 26.48 });
  });
  it("negative profit", () => {
    expect(reservationPL(1000, 1200).profit).toBe(-200);
  });
  it("zero revenue -> 0% margin (no divide by zero)", () => {
    expect(reservationPL(0, 500)).toEqual({ revenue: 0, cost: 500, commission: 0, profit: -500, marginPct: 0 });
  });
});

describe("supplierBalances (AP per supplier, USD)", () => {
  const costs = [
    { supplier_id: "A", amount: 170, currency: "AZN", status: "confirmed" }, // 100 USD
    { supplier_id: "A", amount: 100, currency: "USD" },                       // 100 USD
    { supplier_id: "B", amount: 270, currency: "GEL" },                       // 100 USD
    { supplier_id: null, amount: 50, currency: "USD" },                       // unassigned 50
    { supplier_id: "B", amount: 999, currency: "USD", status: "cancelled" },  // excluded
  ];
  const pays = [
    { supplier_id: "A", amount: 150, currency: "USD" },
    { supplier_id: "B", amount: 270, currency: "GEL", voided: true },          // excluded
  ];
  const fx = { USD: 1, AZN: 1.7, GEL: 2.7 };

  it("groups cost & paid per supplier and computes balance", () => {
    const b = supplierBalances(costs, pays, fx);
    const A = b.find((x) => x.key === "A")!;
    const B = b.find((x) => x.key === "B")!;
    const U = b.find((x) => x.key === "unassigned")!;
    expect(A).toEqual({ key: "A", cost: 200, paid: 150, balance: 50 });
    expect(B).toEqual({ key: "B", cost: 100, paid: 0, balance: 100 }); // cancelled cost & voided pay excluded
    expect(U).toEqual({ key: "unassigned", cost: 50, paid: 0, balance: 50 });
  });
});
