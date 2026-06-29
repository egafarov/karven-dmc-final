import { describe, it, expect } from "vitest";
import { type PricingInput, netCost, sell, sellLocal, hotelAgg } from "./engine";

// REAL CASE — "MOTUL F1 Xperience Azerbaijan" (TOMMY), High Season, from the owner's
// own Excel calculator. Profit is a FIXED 500 AZN per paying person (not a %), and the whole
// calculation is done IN AZN (the sale currency); USD is a derived management figure.
// FX in that file: 1 USD = 1.69 AZN. Sale-currency price rounds up to the cent; USD rounds up to $1.
const MOTUL: PricingInput = {
  fx: { USD: 1, AZN: 1.69 },
  calcCurrency: "AZN", // sale currency — costs summed & the 500 profit added in AZN
  hotels: [
    { name: "Wyndham F1 4*", cur: "AZN", nts: 4, single: 310, suppl: 20, exb: 0 },
    { name: "Gabala Karvansaray", cur: "AZN", nts: 1, single: 100, suppl: 10, exb: 0 },
  ],
  lines: [
    { name: "Per-pax services (meals/museums/water) 485 AZN", cat: "museum", scope: "pp", units: 1, price: 485, cur: "AZN", foc: true },
    { name: "Guide + driver accommodation & mealing 1060 AZN", cat: "guide", scope: "grp", units: 1, price: 1060, cur: "AZN", foc: false },
  ],
  combos: [],
  veh: { cur: "AZN", sedan: 0, sprinter: 0, midi: 1250, bus: 2750 }, // 15pax→32-seat bus 2750, 10pax→18-seat 1250
  leaders: [{ cost: 2325 / 1.69 }], // 1 tour leader, flat 2325 AZN; engine stores leader cost in USD
  tiers: [
    { pax: 15, veh: "bus", pct: 0, pp: 500 },  // fixed 500 AZN profit per pax
    { pax: 10, veh: "midi", pct: 0, pp: 500 },
  ],
  overrides: {},
};

describe("REAL group — MOTUL F1 (fixed 500 AZN/pax, sale currency AZN) reproduces the owner's Excel", () => {
  it("hotel aggregate (USD): DBL pp 715/1.69, single 1340/1.69", () => {
    const H = hotelAgg(MOTUL.hotels, MOTUL.fx);
    expect(H.dblpp).toBeCloseTo(715 / 1.69, 4);
    expect(H.single).toBeCloseTo(1340 / 1.69, 4);
  });

  it("15 pax: SALE = 2109.00 AZN (Excel Double 2109) → USD 1248", () => {
    expect(sellLocal(0, MOTUL)).toBeCloseTo(2109, 2); // AZN, cent-rounded
    expect(sell(0, MOTUL)).toBe(1248);                // USD, rounded up to $1
  });

  it("10 pax: SALE = 2163.50 AZN (Excel Double 2163.5) → USD 1281", () => {
    expect(sellLocal(1, MOTUL)).toBeCloseTo(2163.5, 2);
    expect(sell(1, MOTUL)).toBe(1281);
  });

  it("the embedded profit is exactly 500 AZN/pax (sale − net, in AZN)", () => {
    const netAZN = netCost(MOTUL.tiers[0], MOTUL) * 1.69;
    expect(sellLocal(0, MOTUL) - netAZN).toBeCloseTo(500, 2);
  });
});
