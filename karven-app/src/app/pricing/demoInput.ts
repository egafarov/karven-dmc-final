import type { PricingInput } from "@/lib/pricing/engine";

// Approved demo fixture (DMC_Pricing_Engine_v4.html). Verified by engine.test.ts:
// DBL PP 352.5 · SS 217.5 · tier0 net 592.28 / sell 658 / margin 9.99% · triple 536.45.
export const DEMO_INPUT: PricingInput = {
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
  combos: [
    { name: "Ateshgah + Yanardag combo", members: ["Ateshgah", "Yanardag"], price: 25, cur: "AZN", applied: false },
  ],
  veh: { cur: "USD", sedan: 1100, sprinter: 1850, midi: 2300, bus: 3050 },
  // S3 / LEG-008 — the canonical EIGHT-row global ladder (owner markup fill, option A 2026-07-16).
  // Literal copy of GLOBAL_PAX_TIER_LADDER; config.test.ts pins deep-equality with the source.
  tiers: [
    { pax: 40, veh: "bus", pct: 11, pp: 0, note: "Coach" },
    { pax: 35, veh: "bus", pct: 11.5, pp: 0, note: "Coach" },
    { pax: 30, veh: "bus", pct: 12, pp: 0, note: "Coach" },
    { pax: 25, veh: "bus", pct: 13, pp: 0, note: "Coach" },
    { pax: 20, veh: "midi", pct: 14, pp: 0, note: "Midi" },
    { pax: 15, veh: "midi", pct: 15, pp: 0, note: "Midi" },
    { pax: 10, veh: "midi", pct: 16, pp: 0, note: "Midi" },
    { pax: 10, veh: "sprinter", pct: 17, pp: 0, note: "Sprinter" },
  ],
  leaders: [{ cost: null }],
  childPolicy: { bed: 10, noBed: 20, adult: 11 },
  overrides: {},
};
