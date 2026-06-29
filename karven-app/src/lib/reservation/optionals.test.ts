import { describe, it, expect } from "vitest";
import { optionalEcon, optionalsTotals, type OptionalTour } from "./optionals";

const base: OptionalTour = { channel: "on_site", price_pp: 50, cost_pp: 30, currency: "USD", min_pax: 10, pax: 20, guide_pct: 10, tl_pct: 0 };

describe("optional-tour economics", () => {
  it("runs when uptake reaches min_pax; profit = sell − cost − commissions", () => {
    const e = optionalEcon(base);
    expect(e.runs).toBe(true);
    expect(e.sell).toBe(1000);      // 50 × 20
    expect(e.cost).toBe(600);       // 30 × 20
    expect(e.guideComm).toBe(100);  // 10% of 1000
    expect(e.tlComm).toBe(0);
    expect(e.profit).toBe(300);     // 1000 − 600 − 100
  });

  it("does NOT run below min_pax → zero sell/cost/profit", () => {
    const e = optionalEcon({ ...base, pax: 4 });
    expect(e.runs).toBe(false);
    expect(e.sell).toBe(0);
    expect(e.profit).toBe(0);
  });

  it("guide + TL commissions both come off the sell", () => {
    const e = optionalEcon({ ...base, guide_pct: 10, tl_pct: 5 });
    expect(e.guideComm).toBe(100);
    expect(e.tlComm).toBe(50);
    expect(e.profit).toBe(250);     // 1000 − 600 − 100 − 50
  });

  it("totals convert to USD via FX and track operator-sold sell separately", () => {
    const fx = { USD: 1, AZN: 2 };
    const list: OptionalTour[] = [
      { ...base, channel: "operator_sold", currency: "USD" },                 // sell 1000 USD, profit 300
      { channel: "on_site", price_pp: 100, cost_pp: 40, currency: "AZN", min_pax: 1, pax: 10, guide_pct: 0, tl_pct: 0 }, // sell 1000 AZN=500 USD, profit 600 AZN=300 USD
    ];
    const t = optionalsTotals(list, fx);
    expect(t.sellUSD).toBe(1500);            // 1000 + 500
    expect(t.profitUSD).toBe(600);           // 300 + 300
    expect(t.operatorSoldSellUSD).toBe(1000); // only the operator-sold one
  });
});
