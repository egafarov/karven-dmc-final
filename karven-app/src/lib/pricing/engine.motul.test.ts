import { describe, it, expect } from "vitest";
import { type PricingInput, netCost, sell, hotelAgg } from "./engine";

// REAL CASE — "MOTUL F1 Xperience Azerbaijan" (TOMMY), High Season. The partner is QUOTED in
// USD (the offer is 1300$/1350$). Supplier costs are in AZN (1 USD = 1.69 AZN) and convert to
// USD; the profit is in the SALE currency (USD) — the owner's Excel happened to embed it as
// 500 AZN, but in our program the profit is always in the sale currency, so here 500/1.69 USD.
// Sale price rounds UP to the cent. (Owner then rounds the offer up to 1300/1350 manually.)
const MOTUL: PricingInput = {
  fx: { USD: 1, AZN: 1.69 }, // saleCurrency defaults to USD
  hotels: [
    { name: "Wyndham F1 4*", cur: "AZN", nts: 4, single: 310, suppl: 20, exb: 0 },
    { name: "Gabala Karvansaray", cur: "AZN", nts: 1, single: 100, suppl: 10, exb: 0 },
  ],
  lines: [
    { name: "Per-pax services (meals/museums/water) 485 AZN", cat: "museum", scope: "pp", units: 1, price: 485, cur: "AZN", foc: true },
    { name: "Guide + driver accommodation & mealing 1060 AZN", cat: "guide", scope: "grp", units: 1, price: 1060, cur: "AZN", foc: false },
  ],
  combos: [],
  veh: { cur: "AZN", sedan: 0, sprinter: 0, midi: 1250, bus: 2750 },
  leaders: [{ cost: 2325 / 1.69 }],
  tiers: [
    { pax: 15, veh: "bus", pct: 0, pp: 500 / 1.69 },  // profit in the sale currency (USD)
    { pax: 10, veh: "midi", pct: 0, pp: 500 / 1.69 },
  ],
  overrides: {},
};

describe("REAL group — MOTUL F1 (sold in USD, profit in USD) reconciles to the owner's Excel", () => {
  it("hotel aggregate (USD): DBL pp 715/1.69, single 1340/1.69", () => {
    const H = hotelAgg(MOTUL.hotels, MOTUL.fx);
    expect(H.dblpp).toBeCloseTo(715 / 1.69, 4);
    expect(H.single).toBeCloseTo(1340 / 1.69, 4);
  });

  it("15 pax: net ≈ 952.07 USD, SELL = USD 1247.93 (Excel 1248 / offer 1300)", () => {
    expect(netCost(MOTUL.tiers[0], MOTUL)).toBeCloseTo(952.07, 1);
    expect(sell(0, MOTUL)).toBeCloseTo(1247.93, 2);
  });

  it("10 pax: net ≈ 984.32 USD, SELL = USD 1280.18 (Excel 1281 / offer 1350)", () => {
    expect(netCost(MOTUL.tiers[1], MOTUL)).toBeCloseTo(984.32, 1);
    expect(sell(1, MOTUL)).toBeCloseTo(1280.18, 2);
  });

  it("profit is exactly 500 AZN per pax (in USD = 500/1.69)", () => {
    expect(sell(0, MOTUL) - netCost(MOTUL.tiers[0], MOTUL)).toBeCloseTo(500 / 1.69, 2);
  });
});
