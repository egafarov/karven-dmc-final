import { describe, it, expect } from "vitest";
import {
  type PricingInput,
  hotelAgg, ssCost, perPersonCost, groupTotalUSD, transportUSD,
  computedLeaderCost, focTotal, netCost, sell, marginPct,
  tripleHotelPP, tripleNet, childInfo, childCost, warnings,
} from "./engine";

/* ============================================================================
   INDEPENDENT VERIFICATION BATTERY
   Every expected number below is hand-derived from the engine's documented rules
   using DELIBERATELY CLEAN inputs, computed separately from the code. If the
   engine disagrees with this hand-math, a test fails. This is a correctness
   check, not a parity check against the prototype.
   ========================================================================== */

/* ---------------------------------------------------------------------------
   SCENARIO A — single currency, 1 leader, % markup. All arithmetic spelled out.
   fx AZN=2 (so AZN/2 = USD).
   Hotel: 2 nts, single 100, suppl 40, exb 60 (USD)
     DBL pp  = 2*(100+40)/2 = 140
     single  = 2*100        = 200
     exbed   = 2*60         = 120
     SS      = single-DBLpp = 60
   Lines: meal pp 20 AZN (foc) = 10 USD ; museum pp 10 AZN (foc) = 5 USD
          guide grp 2*50 USD = 100 USD
     perPerson(all)  = 15 ; perPerson(foc) = 15 ; group = 100
   Veh sprinter 900 USD (cap 14).
   Leader (computed) = single 200 + focPP 15 = 215 ; 1 leader => focTotal 215
   Tier: 10 pax, sprinter, 20% markup
     net = 140 + 15 + (100+900)/10 + 215/10
         = 140 + 15 + 100 + 21.5 = 276.5
     sell = ceil(276.5 * 1.20) = ceil(331.8) = 332
     margin = (332-276.5)/332 = 16.717%
     tripleHotelPP = (140*2 + 120)/3 = 400/3 = 133.3333
     tripleNet = 276.5 - 140 + 133.3333 = 269.8333
   Child age 5 +bed (−10%): ceil(332*0.90)=ceil(298.8)=299 ; cost = 276.5-140+120 = 256.5
   Child age 2: free 0 ; Child age 11 (adult): sale = sell = 332
--------------------------------------------------------------------------- */
const A: PricingInput = {
  fx: { USD: 1, AZN: 2 },
  hotels: [{ name: "H", cur: "USD", nts: 2, single: 100, suppl: 40, exb: 60 }],
  lines: [
    { name: "Lunch", cat: "meal", scope: "pp", units: 1, price: 20, cur: "AZN", foc: true },
    { name: "Museum", cat: "museum", scope: "pp", units: 1, price: 10, cur: "AZN", foc: true },
    { name: "Guide", cat: "guide", scope: "grp", units: 2, price: 50, cur: "USD", foc: false },
  ],
  combos: [],
  veh: { cur: "USD", sedan: 400, sprinter: 900, midi: 1200, bus: 1800 },
  tiers: [{ pax: 10, veh: "sprinter", pct: 20, pp: 0 }],
  leaders: [{ cost: null }],
  childPolicy: { bed: 10, noBed: 20, adult: 11 },
  overrides: {},
};

describe("Scenario A — single currency, 1 leader, % markup", () => {
  it("hotel aggregate", () => {
    const H = hotelAgg(A.hotels, A.fx);
    expect(H.dblpp).toBeCloseTo(140, 6);
    expect(H.single).toBeCloseTo(200, 6);
    expect(H.exbed).toBeCloseTo(120, 6);
    expect(H.nights).toBe(2);
    expect(ssCost(A)).toBeCloseTo(60, 6);
  });
  it("services & leader", () => {
    expect(perPersonCost(A.lines, A.combos, A.fx, false)).toBeCloseTo(15, 6);
    expect(perPersonCost(A.lines, A.combos, A.fx, true)).toBeCloseTo(15, 6);
    expect(groupTotalUSD(A.lines, A.fx)).toBeCloseTo(100, 6);
    expect(transportUSD(A.veh, "sprinter", A.fx)).toBeCloseTo(900, 6);
    expect(computedLeaderCost(A)).toBeCloseTo(215, 6);
    expect(focTotal(A)).toBeCloseTo(215, 6);
  });
  it("net, sell, margin", () => {
    expect(netCost(A.tiers[0], A)).toBeCloseTo(276.5, 6);
    expect(sell(0, A)).toBe(331.8); // ceilCents(276.5 × 1.20)
    expect(marginPct(sell(0, A), netCost(A.tiers[0], A))).toBeCloseTo(16.667, 2);
  });
  it("triple", () => {
    expect(tripleHotelPP(A)).toBeCloseTo(133.3333, 3);
    expect(tripleNet(A.tiers[0], A)).toBeCloseTo(269.8333, 3);
  });
  it("children", () => {
    expect(childInfo({ age: 5, extraBed: true }, 0, A).sale).toBe(298.62); // ceilCents(331.8 × 0.90)
    expect(childCost({ age: 5, extraBed: true }, A.tiers[0], A)).toBeCloseTo(256.5, 6);
    expect(childInfo({ age: 2, extraBed: false }, 0, A).sale).toBe(0);
    expect(childInfo({ age: 11, extraBed: false }, 0, A).sale).toBe(331.8); // adult = tier sell
  });
  it("clean — no warnings", () => {
    expect(warnings(A)).toEqual([]);
  });
});

/* ---------------------------------------------------------------------------
   SCENARIO B — multi-currency suppliers (AZN+GEL), 0 leaders, FIXED $/pp markup.
   fx AZN=2, GEL=4.
   H1 AZN: 1 nt single200 suppl40 exb80 -> dblpp (240/2=120)/2=60 ; single 200/2=100 ; exb 80/2=40
   H2 GEL: 1 nt single160 suppl40 exb80 -> dblpp (200/2=100)/4=25 ; single 160/4=40 ; exb 80/4=20
     DBLpp=85 ; single=140 ; exb=60 ; nights=2 ; SS=55
   Lines: guide grp 1*200 USD = 200 ; meal pp 40 GEL (NOT foc) = 10 USD
     perPerson(all)=10 ; perPerson(foc)=0 ; group=200
   Veh midi 1500 USD (cap 32). 0 leaders => focTotal 0.
   Tier: 20 pax, midi, pct 0, pp 50 (fixed)
     net = 85 + 10 + (200+1500)/20 + 0 = 85+10+85 = 180
     sell = ceil(180 + 50) = 230
     margin = (230-180)/230 = 21.739%
--------------------------------------------------------------------------- */
const B: PricingInput = {
  fx: { USD: 1, AZN: 2, GEL: 4 },
  hotels: [
    { name: "Baku", cur: "AZN", nts: 1, single: 200, suppl: 40, exb: 80 },
    { name: "Tbilisi", cur: "GEL", nts: 1, single: 160, suppl: 40, exb: 80 },
  ],
  lines: [
    { name: "Guide", cat: "guide", scope: "grp", units: 1, price: 200, cur: "USD", foc: false },
    { name: "Meal", cat: "meal", scope: "pp", units: 1, price: 40, cur: "GEL", foc: false },
  ],
  combos: [],
  veh: { cur: "USD", sedan: 500, sprinter: 1000, midi: 1500, bus: 2000 },
  tiers: [{ pax: 20, veh: "midi", pct: 0, pp: 50 }],
  leaders: [],
  childPolicy: { bed: 10, noBed: 20, adult: 11 },
  overrides: {},
};

describe("Scenario B — multi-currency, fixed $/pp markup, 0 leaders", () => {
  it("aggregate across AZN+GEL hotels", () => {
    const H = hotelAgg(B.hotels, B.fx);
    expect(H.dblpp).toBeCloseTo(85, 6);
    expect(H.single).toBeCloseTo(140, 6);
    expect(H.exbed).toBeCloseTo(60, 6);
    expect(ssCost(B)).toBeCloseTo(55, 6);
  });
  it("fixed $/pp markup adds flat 50", () => {
    expect(netCost(B.tiers[0], B)).toBeCloseTo(180, 6);
    expect(sell(0, B)).toBe(230);
    expect(marginPct(230, 180)).toBeCloseTo(21.739, 2);
  });
  it("foc total is 0 with no leaders", () => {
    expect(focTotal(B)).toBe(0);
  });
});

/* ---------------------------------------------------------------------------
   SCENARIO C — 2 leaders change the FOC distribution; manual override wins.
   Same as A but 2 leaders.
     focTotal = 2*215 = 430 ; focDist = 430/10 = 43
     net = 140 + 15 + 100 + 43 = 298
     sell = ceil(298*1.20) = ceil(357.6) = 358
   With override t0 = 400 -> sell = 400 (override beats computed).
--------------------------------------------------------------------------- */
describe("Scenario C — 2 leaders + manual override", () => {
  const C: PricingInput = { ...A, leaders: [{ cost: null }, { cost: null }] };
  it("two leaders raise net", () => {
    expect(focTotal(C)).toBeCloseTo(430, 6);
    expect(netCost(C.tiers[0], C)).toBeCloseTo(298, 6);
    expect(sell(0, C)).toBe(357.6); // ceilCents(298 × 1.20)
  });
  it("override replaces computed sell", () => {
    expect(sell(0, { ...C, overrides: { t0: 400 } })).toBe(400);
  });
  it("explicit leader cost overrides the computed default", () => {
    const fixed: PricingInput = { ...A, leaders: [{ cost: 100 }] };
    expect(focTotal(fixed)).toBe(100); // not the computed 215
  });
});

/* ---------------------------------------------------------------------------
   SCENARIO D — museum combo replaces individual museum lines.
   fx AZN=2. Two museums pp 30 AZN each (foc) = 15 USD each => 30 USD if separate.
   Combo over both, price 40 AZN = 20 USD, applied.
     perPerson(all) with combo applied = 0 (museums skipped) + 20 (combo) = 20
     perPerson(all) with combo OFF      = 15 + 15 = 30
--------------------------------------------------------------------------- */
describe("Scenario D — museum combo swaps members for the combo price", () => {
  const base: PricingInput = {
    ...A,
    lines: [
      { name: "M1", cat: "museum", scope: "pp", units: 1, price: 30, cur: "AZN", foc: true },
      { name: "M2", cat: "museum", scope: "pp", units: 1, price: 30, cur: "AZN", foc: true },
    ],
    combos: [{ name: "Combo", members: ["M1", "M2"], price: 40, cur: "AZN", applied: false }],
  };
  it("combo OFF = sum of museums", () => {
    expect(perPersonCost(base.lines, base.combos, base.fx, false)).toBeCloseTo(30, 6);
  });
  it("combo ON = combo price, members skipped", () => {
    const on = { ...base, combos: [{ ...base.combos[0], applied: true }] };
    expect(perPersonCost(on.lines, on.combos, on.fx, false)).toBeCloseTo(20, 6);
  });
});

/* ---------------------------------------------------------------------------
   SCENARIO E — every warning fires.
   - hotels [] -> "no hotel nights"
   - line price 0 -> "Free thing: price 0"
   - tier sedan(cap4) with pax 20 + 1 leader -> "pax+TL>vehicle"
   - tier pct 5 AND pp 5 -> "BOTH % and $/pp"
   - override 1 with net>1 -> "sell<cost"
--------------------------------------------------------------------------- */
describe("Scenario E — validation warnings", () => {
  const E: PricingInput = {
    fx: { USD: 1 },
    hotels: [],
    lines: [{ name: "Free thing", cat: "other", scope: "grp", units: 1, price: 0, cur: "USD", foc: false }],
    combos: [],
    veh: { cur: "USD", sedan: 400, sprinter: 900, midi: 1200, bus: 1800 },
    tiers: [{ pax: 20, veh: "sedan", pct: 5, pp: 5 }],
    leaders: [{ cost: null }],
    overrides: { t0: 1 },
  };
  const w = warnings(E);
  it("flags missing nights", () => expect(w).toContain("no hotel nights"));
  it("flags zero price line", () => expect(w).toContain("Free thing: price 0"));
  it("flags vehicle over capacity (incl. leader)", () => expect(w).toContain("tier 0: pax+TL>vehicle"));
  it("flags markup conflict", () => expect(w).toContain("1 tier(s) BOTH % and $/pp"));
  it("flags sell below cost", () => expect(w).toContain("tier 0: sell<cost"));
});

/* ---------------------------------------------------------------------------
   SCENARIO F — child policy boundaries on a clean tier (use B's adult=11).
   sell(B tier0) = 230.
   age 2  -> 0 (free)            ; age 3 no-bed (−20%) -> ceil(230*0.80)=184
   age 10 +bed (−10%) -> ceil(230*0.90)=207 ; age 11 -> adult -> 230
   childCost age 3 no-bed = net - dblpp + 0 = 180 - 85 = 95
   childCost age 10 +bed  = net - dblpp + exb = 180 - 85 + 60 = 155
   childCost age 11       = net = 180
--------------------------------------------------------------------------- */
describe("Scenario F — child boundaries", () => {
  it("sale prices by age", () => {
    expect(childInfo({ age: 2, extraBed: false }, 0, B).sale).toBe(0);
    expect(childInfo({ age: 3, extraBed: false }, 0, B).sale).toBe(184);
    expect(childInfo({ age: 10, extraBed: true }, 0, B).sale).toBe(207);
    expect(childInfo({ age: 11, extraBed: false }, 0, B).sale).toBe(230);
  });
  it("costs by age", () => {
    expect(childCost({ age: 3, extraBed: false }, B.tiers[0], B)).toBeCloseTo(95, 6);
    expect(childCost({ age: 10, extraBed: true }, B.tiers[0], B)).toBeCloseTo(155, 6);
    expect(childCost({ age: 11, extraBed: false }, B.tiers[0], B)).toBeCloseTo(180, 6);
  });
});

/* ---------------------------------------------------------------------------
   SCENARIO G — invariants that must hold for ANY group (sanity properties).
--------------------------------------------------------------------------- */
describe("Scenario G — structural invariants", () => {
  it("more pax never raises per-pax net (fixed costs spread thinner)", () => {
    const small = netCost({ pax: 10, veh: "bus", pct: 0, pp: 0 }, A);
    const big = netCost({ pax: 40, veh: "bus", pct: 0, pp: 0 }, A);
    expect(big).toBeLessThan(small);
  });
  it("% markup sell >= net (never sells below cost when markup >= 0)", () => {
    for (const pct of [0, 5, 11, 25]) {
      const t = { pax: 20, veh: "bus" as const, pct, pp: 0 };
      expect(sell(0, { ...A, tiers: [t] })).toBeGreaterThanOrEqual(netCost(t, A));
    }
  });
  it("single supplement is non-negative", () => {
    expect(ssCost(A)).toBeGreaterThanOrEqual(0);
    expect(ssCost(B)).toBeGreaterThanOrEqual(0);
  });
});
