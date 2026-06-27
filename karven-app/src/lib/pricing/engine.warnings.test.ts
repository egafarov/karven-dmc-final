import { describe, it, expect } from "vitest";
import { type PricingInput, warnings } from "./engine";

const base: PricingInput = {
  fx: { USD: 1, AZN: 2 },
  hotels: [{ name: "H", cur: "USD", nts: 1, single: 100, suppl: 20, exb: 30 }],
  lines: [{ name: "Guide", cat: "guide", scope: "grp", units: 1, price: 100, cur: "USD", foc: false }],
  combos: [],
  veh: { cur: "USD", sedan: 400, sprinter: 900, midi: 1200, bus: 1800 },
  tiers: [{ pax: 10, veh: "sprinter", pct: 20, pp: 0 }],
  leaders: [{ cost: null }],
  overrides: {},
};

describe("warnings — added guards (audit S3)", () => {
  it("flags pax <= 0 and does not crash with Infinity/NaN", () => {
    const w = warnings({ ...base, tiers: [{ pax: 0, veh: "sprinter", pct: 20, pp: 0 }] });
    expect(w).toContain("tier 0: pax must be > 0");
  });

  it("flags a currency missing from the FX table", () => {
    const w = warnings({ ...base, hotels: [{ name: "H", cur: "TRY", nts: 1, single: 100, suppl: 20, exb: 30 }] });
    expect(w.some((m) => m.includes("currency TRY missing from FX"))).toBe(true);
  });

  it("clean input still yields no warnings", () => {
    expect(warnings(base)).toEqual([]);
  });
});
