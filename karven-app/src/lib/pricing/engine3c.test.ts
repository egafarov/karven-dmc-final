import { describe, it, expect } from "vitest";
import { type PricingInput, sell, ssCost } from "./engine";
import { combineQuote, type Segment } from "./multi";

// END-TO-END: raw per-country costs → OUR engine → combineQuote → compare to the real
// WG LMKIG11N 3-country program. Per-country PricingInputs were reconstructed from the source
// calculators and independently verified (engine.sell reproduces each leg's 4*STD per pax).
// Sale currency USD. pax tiers 30/25/20/15/10.

const TIERS_AZ = [
  { pax: 30, veh: "midi" as const, pct: 12, pp: 0 }, { pax: 25, veh: "midi" as const, pct: 12, pp: 0 },
  { pax: 20, veh: "midi" as const, pct: 12, pp: 0 }, { pax: 15, veh: "midi" as const, pct: 12, pp: 0 },
  { pax: 10, veh: "sprinter" as const, pct: 12, pp: 0 },
];
const TIERS_BUS = [
  { pax: 30, veh: "bus" as const, pct: 10, pp: 0 }, { pax: 25, veh: "bus" as const, pct: 10, pp: 0 },
  { pax: 20, veh: "bus" as const, pct: 10, pp: 0 }, { pax: 15, veh: "midi" as const, pct: 10, pp: 0 },
  { pax: 10, veh: "sprinter" as const, pct: 10, pp: 0 },
];

const AZ_lines = [
  { name: "Museums", cat: "museum", scope: "pp" as const, units: 1, price: 58, cur: "AZN", foc: true },
  { name: "L1", cat: "meal", scope: "pp" as const, units: 1, price: 25, cur: "AZN", foc: true },
  { name: "L2", cat: "meal", scope: "pp" as const, units: 1, price: 25, cur: "AZN", foc: true },
  { name: "L3", cat: "meal", scope: "pp" as const, units: 1, price: 25, cur: "AZN", foc: true },
  { name: "D1", cat: "meal", scope: "pp" as const, units: 1, price: 28, cur: "AZN", foc: true },
  { name: "D2", cat: "meal", scope: "pp" as const, units: 1, price: 28, cur: "AZN", foc: true },
  { name: "D3", cat: "meal", scope: "pp" as const, units: 1, price: 28, cur: "AZN", foc: true },
  { name: "Water", cat: "meal", scope: "pp" as const, units: 1, price: 4, cur: "AZN", foc: true },
  { name: "Guide", cat: "guide", scope: "grp" as const, units: 1, price: 520, cur: "AZN", foc: false },
  { name: "Transport", cat: "transport", scope: "grp" as const, units: 1, price: 2193, cur: "AZN", foc: false },
  { name: "GD acc", cat: "other", scope: "grp" as const, units: 1, price: 80, cur: "AZN", foc: false },
  { name: "GD meal", cat: "other", scope: "grp" as const, units: 1, price: 80, cur: "AZN", foc: false },
];
const azBase = { saleCurrency: "USD" as const, fx: { USD: 1, AZN: 1.69 }, combos: [], leaders: [{ cost: null }], tiers: TIERS_AZ, lines: AZ_lines, veh: { cur: "AZN", sedan: 0, sprinter: 0, midi: 0, bus: 0 } };
const AZ_HIGH: PricingInput = { ...azBase, hotels: [{ name: "Wyndham", cur: "AZN", nts: 2, single: 100, suppl: 20, exb: 0 }, { name: "Macara", cur: "AZN", nts: 1, single: 80, suppl: 20, exb: 0 }] };
const AZ_LOW: PricingInput = { ...azBase, hotels: [{ name: "Wyndham", cur: "AZN", nts: 2, single: 100, suppl: 20, exb: 0 }, { name: "Macara", cur: "AZN", nts: 1, single: 75, suppl: 15, exb: 0 }] };

const AM_lines = (exp: number) => [
  { name: "Lunch", cat: "meal", scope: "pp" as const, units: 1, price: 21000, cur: "AMD", foc: true },
  { name: "Dinner", cat: "meal", scope: "pp" as const, units: 1, price: 17500, cur: "AMD", foc: true },
  { name: "Museums", cat: "museum", scope: "pp" as const, units: 1, price: 4000, cur: "AMD", foc: true },
  { name: "Water", cat: "meal", scope: "pp" as const, units: 1, price: 900, cur: "AMD", foc: true },
  { name: "Guide", cat: "guide", scope: "grp" as const, units: 1, price: 105000, cur: "AMD", foc: false },
  { name: "GD expenses", cat: "other", scope: "grp" as const, units: 1, price: exp, cur: "AMD", foc: false },
];
const amBase = { saleCurrency: "USD" as const, fx: { USD: 1, AMD: 385 }, combos: [], leaders: [], tiers: TIERS_BUS, veh: { cur: "AMD", sedan: 290000, sprinter: 318000, midi: 333000, bus: 365000 } };
const AM_HIGH: PricingInput = { ...amBase, lines: AM_lines(299000), hotels: [{ name: "Ani Plaza", cur: "AMD", nts: 1, single: 112000, suppl: 0, exb: 0 }] };
const AM_LOW: PricingInput = { ...amBase, lines: AM_lines(265000), hotels: [{ name: "Ani Plaza", cur: "AMD", nts: 1, single: 86000, suppl: 0, exb: 0 }] };

const GE_lines = (exp: number) => [
  { name: "Lunch", cat: "meal", scope: "pp" as const, units: 1, price: 135, cur: "GEL", foc: true },
  { name: "Dinner", cat: "meal", scope: "pp" as const, units: 1, price: 130, cur: "GEL", foc: true },
  { name: "Museums", cat: "museum", scope: "pp" as const, units: 1, price: 5, cur: "GEL", foc: true },
  { name: "Water", cat: "meal", scope: "pp" as const, units: 1, price: 4, cur: "GEL", foc: true },
  { name: "Guide", cat: "guide", scope: "grp" as const, units: 1, price: 750, cur: "GEL", foc: false },
  { name: "GD expenses", cat: "other", scope: "grp" as const, units: 1, price: exp, cur: "GEL", foc: false },
];
const geBase = { saleCurrency: "USD" as const, fx: { USD: 1, GEL: 2.75 }, combos: [], leaders: [], tiers: TIERS_BUS, veh: { cur: "GEL", sedan: 1500, sprinter: 2050, midi: 2300, bus: 3916 } };
const GE_HIGH: PricingInput = { ...geBase, lines: GE_lines(1880.33), hotels: [{ name: "Ibis", cur: "USD", nts: 3, single: 70, suppl: 0, exb: 0 }] };
const GE_LOW: PricingInput = { ...geBase, lines: GE_lines(1689.17), hotels: [{ name: "Ibis", cur: "USD", nts: 3, single: 50, suppl: 0, exb: 0 }] };

const toSegment = (label: string, cur: string, input: PricingInput): Segment => ({
  label, costCurrency: cur,
  tiers: input.tiers.map((t, i) => ({ pax: t.pax, sell: sell(i, input) })),
  singleSupp: Math.round(ssCost(input) * 100) / 100,
});

describe("END-TO-END: raw costs → engine → combine reproduces WG LMKIG11N program (±1.5 USD)", () => {
  const DOCX_HIGH: Record<number, number> = { 30: 1003, 25: 1051, 20: 1121, 15: 1189, 10: 1385 };
  const DOCX_LOW: Record<number, number> = { 30: 924, 25: 970, 20: 1038, 15: 1105, 10: 1294 };

  it("HIGH season combined per pax matches the program within ~1 USD", () => {
    const q = combineQuote([toSegment("AZ", "AZN", AZ_HIGH), toSegment("AM", "AMD", AM_HIGH), toSegment("GE", "GEL", GE_HIGH)], "USD");
    for (const t of q.tiers) {
      expect(Math.abs(t.totalUSD - DOCX_HIGH[t.pax])).toBeLessThan(1.5);
      expect(t.complete).toBe(true);
    }
  });

  it("LOW season combined per pax matches the program within ~1 USD", () => {
    const q = combineQuote([toSegment("AZ", "AZN", AZ_LOW), toSegment("AM", "AMD", AM_LOW), toSegment("GE", "GEL", GE_LOW)], "USD");
    for (const t of q.tiers) {
      expect(Math.abs(t.totalUSD - DOCX_LOW[t.pax])).toBeLessThan(1.5);
    }
  });
});
