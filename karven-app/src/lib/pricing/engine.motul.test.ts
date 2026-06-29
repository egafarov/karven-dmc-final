import { describe, it, expect } from "vitest";
import { type PricingInput, netCost, sell, hotelAgg } from "./engine";

// REAL CASE — "MOTUL F1 Xperience Azerbaijan" (TOMMY), High Season, from the owner's
// own Excel calculator. Profit is a FIXED 500 AZN per paying person (not a %).
// FX used in that file: 1 USD = 1.69 AZN.  Markup pp = 500 AZN = 500/1.69 USD.
// All supplier inputs are in AZN; management price comes out in USD.
const FX = { USD: 1, AZN: 1.69 };
const PROFIT_AZN = 500;

const MOTUL: PricingInput = {
  fx: FX,
  // Wyndham F1 (4 nts, single 310, dbl-suppl 20) + Gabala Karvansaray (1 nt, 100/10)
  hotels: [
    { name: "Wyndham F1 4*", cur: "AZN", nts: 4, single: 310, suppl: 20, exb: 0 },
    { name: "Gabala Karvansaray", cur: "AZN", nts: 1, single: 100, suppl: 10, exb: 0 },
  ],
  // per-pax services (meals 165 + dinners 170 + museums 140 + water 10 = 485 AZN); leader also consumes them
  lines: [
    { name: "Per-pax services (meals/museums/water)", cat: "museum", scope: "pp", units: 1, price: 485, cur: "AZN", foc: true },
    // group services: guide 780 + guide&driver accom 80 + mealing 200 = 1060 AZN (transport is per-tier via veh)
    { name: "Guide + driver accommodation & mealing", cat: "guide", scope: "grp", units: 1, price: 1060, cur: "AZN", foc: false },
  ],
  combos: [],
  veh: { cur: "AZN", sedan: 0, sprinter: 0, midi: 1250, bus: 2750 }, // 15pax→bus 2750, 10pax→midi 1250
  leaders: [{ cost: 2325 / 1.69 }], // 1 tour leader, flat 2325 AZN expenses
  tiers: [
    { pax: 15, veh: "bus", pct: 0, pp: PROFIT_AZN / 1.69 },
    { pax: 10, veh: "midi", pct: 0, pp: PROFIT_AZN / 1.69 },
  ],
  overrides: {},
};

describe("REAL group — MOTUL F1 (fixed 500 AZN/pax profit) reproduces the owner's Excel to the manat", () => {
  it("hotel aggregate (USD): DBL pp 715/1.69, single 1340/1.69", () => {
    const H = hotelAgg(MOTUL.hotels, FX);
    expect(H.dblpp).toBeCloseTo(715 / 1.69, 4);   // 715 AZN -> 423.08 USD
    expect(H.single).toBeCloseTo(1340 / 1.69, 4); // 1340 AZN -> 792.90 USD
  });

  it("15 pax: net ≈ 952.08 USD, SELL = USD 1248 (Excel: Double 2109 AZN, USD 1248)", () => {
    expect(netCost(MOTUL.tiers[0], MOTUL)).toBeCloseTo(952.08, 1);
    expect(sell(0, MOTUL)).toBe(1248);
  });

  it("10 pax: net ≈ 984.32 USD, SELL = USD 1281 (Excel: Double 2163.5 AZN, USD 1281)", () => {
    expect(netCost(MOTUL.tiers[1], MOTUL)).toBeCloseTo(984.32, 1);
    expect(sell(1, MOTUL)).toBe(1281);
  });

  it("the fixed profit is exactly 500 AZN/pax (sell − net = 500/1.69 USD)", () => {
    const profitUSD = sell(0, MOTUL) - netCost(MOTUL.tiers[0], MOTUL);
    expect(profitUSD * 1.69).toBeCloseTo(500, 0); // back to AZN ≈ 500
  });
});
