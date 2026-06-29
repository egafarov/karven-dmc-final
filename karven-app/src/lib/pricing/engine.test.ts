import { describe, it, expect } from "vitest";
import {
  type PricingInput, hotelAgg, ssCost, perPersonCost, groupTotalUSD,
  computedLeaderCost, netCost, sell, marginPct, tripleHotelPP, tripleNet,
  childInfo, warnings,
} from "./engine";

// EXACT fixture from the approved prototype DMC_Pricing_Engine_v4.html
const PROTO: PricingInput = {
  fx: { USD: 1, AZN: 1.7, GEL: 2.7, AMD: 387, EUR: 0.92 },
  hotels: [
    { name: "Wyndham Baku 4*", cur: "USD", nts: 2, single: 110, suppl: 20, exb: 35 },
    { name: "Macara Sheki 4*", cur: "USD", nts: 1, single: 80, suppl: 20, exb: 25 },
    { name: "Episode Tbilisi 4*", cur: "USD", nts: 3, single: 90, suppl: 25, exb: 30 },
  ],
  lines: [
    { name: "Typical local lunch", cat: "meal", scope: "pp", units: 1, price: 28, cur: "AZN", foc: true },
    { name: "Typical asian lunch", cat: "meal", scope: "pp", units: 1, price: 35, cur: "AZN", foc: true },
    { name: "Typical open buffet lunch", cat: "meal", scope: "pp", units: 1, price: 40, cur: "AZN", foc: true },
    { name: "Typical local dinner", cat: "meal", scope: "pp", units: 2, price: 30, cur: "AZN", foc: true },
    { name: "Gobustan", cat: "museum", scope: "pp", units: 1, price: 15, cur: "AZN", foc: true },
    { name: "Ateshgah", cat: "museum", scope: "pp", units: 1, price: 15, cur: "AZN", foc: true },
    { name: "Yanardag", cat: "museum", scope: "pp", units: 1, price: 15, cur: "AZN", foc: true },
    { name: "Water", cat: "water", scope: "pp", units: 6, price: 1, cur: "AZN", foc: true },
    { name: "Full-day guide (5d)", cat: "guide", scope: "grp", units: 5, price: 120, cur: "USD", foc: false },
    { name: "Guide airport transfer", cat: "guide", scope: "grp", units: 1, price: 50, cur: "USD", foc: false },
    { name: "Guide&driver accommodation", cat: "exp", scope: "grp", units: 1, price: 80, cur: "USD", foc: false },
    { name: "Guide&driver mealing", cat: "exp", scope: "grp", units: 1, price: 80, cur: "USD", foc: false },
  ],
  combos: [{ name: "Ateshgah + Yanardag combo", members: ["Ateshgah", "Yanardag"], price: 25, cur: "AZN", applied: false }],
  veh: { cur: "USD", sedan: 1100, sprinter: 1850, midi: 2300, bus: 3050 },
  tiers: [
    { pax: 40, veh: "bus", pct: 11, pp: 0 },
    { pax: 30, veh: "bus", pct: 12, pp: 0 },
    { pax: 10, veh: "sprinter", pct: 17, pp: 0, note: "Sprinter" },
    { pax: 10, veh: "midi", pct: 16, pp: 0, note: "Midi-bus" },
  ],
  leaders: [{ cost: null }],
  childPolicy: { bed: 10, noBed: 20, adult: 11 },
  overrides: {},
};

describe("pricing engine — matches the approved prototype exactly", () => {
  it("hotel aggregate (Single+Suppl+ExtraBed model)", () => {
    const H = hotelAgg(PROTO.hotels, PROTO.fx);
    expect(H.dblpp).toBeCloseTo(352.5, 4);
    expect(H.single).toBeCloseTo(570, 4);
    expect(H.exbed).toBeCloseTo(185, 4);
    expect(H.nights).toBe(6);
  });
  it("single supplement cost = single − DBL PP", () => {
    expect(ssCost(PROTO)).toBeCloseTo(217.5, 4);
  });
  it("per-person services = 214 AZN ÷ 1.70", () => {
    expect(perPersonCost(PROTO.lines, PROTO.combos, PROTO.fx, false)).toBeCloseTo(214 / 1.7, 4);
  });
  it("group services total = $810", () => {
    expect(groupTotalUSD(PROTO.lines, PROTO.fx)).toBeCloseTo(810, 4);
  });
  it("leader cost = single 570 + FOC per-person", () => {
    expect(computedLeaderCost(PROTO)).toBeCloseTo(570 + 214 / 1.7, 4);
  });
  it("tier0 (40 pax, bus): NET ≈ 592.28, SELL = 657.43 (USD sale, cent-rounded), margin ≈ 9.91%", () => {
    const net = netCost(PROTO.tiers[0], PROTO);
    expect(net).toBeCloseTo(592.28, 2);
    const s = sell(0, PROTO);
    expect(s).toBe(657.44); // ceilCents(net × 1.11)
    expect(marginPct(s, net)).toBeCloseTo(9.91, 1);
  });
  it("triple = DBL+EXB, sold at DBL PP: triple net ≈ 536.45, triple hotel pp ≈ 296.67", () => {
    expect(tripleHotelPP(PROTO)).toBeCloseTo(296.667, 2);
    expect(tripleNet(PROTO.tiers[0], PROTO)).toBeCloseTo(536.45, 2);
  });
  it("child 3–11 with extra bed: −10% off the tier sell", () => {
    const info = childInfo({ age: 5, extraBed: true }, 0, PROTO);
    expect(info.sale).toBe(591.7); // ceilCents(657.44 × 0.90)
    expect(info.rule).toContain("+bed −10%");
  });
  it("no warnings for a clean, fully-priced quote", () => {
    expect(warnings(PROTO)).toEqual([]);
  });
  it("manual override replaces the computed sell", () => {
    const s = sell(0, { ...PROTO, overrides: { t0: 700 } });
    expect(s).toBe(700);
  });
});
