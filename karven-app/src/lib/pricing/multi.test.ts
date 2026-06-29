import { describe, it, expect } from "vitest";
import { combineQuote, type Segment } from "./multi";

// Real example: WG LMKIG11N 2026 — Azerbaijan + Georgia + Armenia, 4*STD, sale currency USD.
// Per-country per-pax sells verified against the source calculators (4*STD column). Combining
// them must reproduce the client program's printed prices and single supplement.
// pax tiers: 30+1, 25+1, 20+1, 15+1, 10+1.

const seg = (label: string, cur: string, sells: number[], ss: number): Segment => ({
  label, costCurrency: cur,
  tiers: [30, 25, 20, 15, 10].map((pax, i) => ({ pax, sell: sells[i] })),
  singleSupp: ss,
});

describe("multi-country combine — reproduces the real WG LMKIG11N 3-country quote", () => {
  it("HIGH season: combined 4*STD per pax = docx 1003/1051/1121/1189/1385, SS 240", () => {
    const az = seg("Azerbaijan", "AZN", [334, 349, 371, 408, 483], 73);
    const arm = seg("Armenia", "AMD", [357, 372, 394, 424, 490], 97);
    const geo = seg("Georgia", "GEL", [312.4377, 329.9053, 356.1066, 356.6821, 412.4732], 70);
    const q = combineQuote([az, arm, geo], "USD");
    const byPax = Object.fromEntries(q.tiers.map((t) => [t.pax, t.totalUSD]));
    expect(byPax[30]).toBeCloseTo(1003.44, 1); // docx 1003
    expect(byPax[25]).toBeCloseTo(1050.91, 1); // docx 1051
    expect(byPax[20]).toBeCloseTo(1121.11, 1); // docx 1121
    expect(byPax[15]).toBeCloseTo(1188.68, 1); // docx 1189
    expect(byPax[10]).toBeCloseTo(1385.47, 1); // docx 1385
    expect(q.singleSuppUSD).toBe(240);
    expect(q.tiers.every((t) => t.complete)).toBe(true);
  });

  it("LOW season: combined 4*STD per pax = docx 924/970/1038/1105/1294, SS 197", () => {
    const az = seg("Azerbaijan", "AZN", [330, 345, 367, 405, 479], 73);
    const arm = seg("Armenia", "AMD", [317, 331, 352, 381, 443], 74);
    const geo = seg("Georgia", "GEL", [276.8889, 293.8467, 319.2834, 318.5845, 371.8268], 50);
    const q = combineQuote([az, arm, geo], "USD");
    const byPax = Object.fromEntries(q.tiers.map((t) => [t.pax, t.totalUSD]));
    expect(byPax[30]).toBeCloseTo(923.89, 1); // docx 924
    expect(byPax[10]).toBeCloseTo(1293.83, 1); // docx 1294
    expect(q.singleSuppUSD).toBe(197);
  });

  it("per-segment breakdown is preserved for each tier", () => {
    const az = seg("Azerbaijan", "AZN", [334, 349, 371, 408, 483], 73);
    const arm = seg("Armenia", "AMD", [357, 372, 394, 424, 490], 97);
    const q = combineQuote([az, arm], "USD");
    const t30 = q.tiers.find((t) => t.pax === 30)!;
    expect(t30.perSegment.map((p) => p.label)).toEqual(["Azerbaijan", "Armenia"]);
    expect(t30.totalUSD).toBe(691); // 334 + 357
  });

  it("flags a missing segment tier instead of silently summing 0 (the Excel bug)", () => {
    const az: Segment = { label: "Azerbaijan", costCurrency: "AZN", tiers: [{ pax: 40, sell: 300 }, { pax: 30, sell: 334 }], singleSupp: 73 };
    const arm: Segment = { label: "Armenia", costCurrency: "AMD", tiers: [{ pax: 30, sell: 357 }], singleSupp: 97 };
    const q = combineQuote([az, arm], "USD");
    const t40 = q.tiers.find((t) => t.pax === 40)!;
    expect(t40.complete).toBe(false);
    expect(t40.missing).toEqual(["Armenia"]); // Armenia has no 40-pax tier → flagged, not summed as 0
    const t30 = q.tiers.find((t) => t.pax === 30)!;
    expect(t30.complete).toBe(true);
    expect(t30.totalUSD).toBe(691);
  });

  it("EUR sale currency: sums sellLocal and rounds up to the cent", () => {
    const a: Segment = { label: "A", costCurrency: "AZN", tiers: [{ pax: 20, sell: 100, sellLocal: 92.011 }], singleSupp: 10, singleSuppLocal: 9.2 };
    const b: Segment = { label: "B", costCurrency: "GEL", tiers: [{ pax: 20, sell: 50, sellLocal: 46.003 }], singleSupp: 5, singleSuppLocal: 4.6 };
    const q = combineQuote([a, b], "EUR");
    const t = q.tiers[0];
    expect(t.totalUSD).toBe(150);            // 100 + 50
    expect(t.totalLocal).toBe(138.02);        // ceilCents(92.011 + 46.003 = 138.014)
    expect(q.singleSuppLocal).toBe(13.8);     // 9.2 + 4.6
  });
});
