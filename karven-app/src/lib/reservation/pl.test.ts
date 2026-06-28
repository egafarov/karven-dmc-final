import { describe, it, expect } from "vitest";
import { costLineUSD, sumCostUSD, quotedRevenueUSD, reservationPL } from "./pl";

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
    expect(reservationPL(26320, 20000)).toEqual({ revenue: 26320, cost: 20000, profit: 6320, marginPct: 24.01 });
  });
  it("negative profit", () => {
    expect(reservationPL(1000, 1200).profit).toBe(-200);
  });
  it("zero revenue -> 0% margin (no divide by zero)", () => {
    expect(reservationPL(0, 500)).toEqual({ revenue: 0, cost: 500, profit: -500, marginPct: 0 });
  });
});
