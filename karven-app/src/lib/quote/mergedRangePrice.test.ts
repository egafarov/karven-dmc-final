// D0 (owner decision A) — the price of a MERGED commercial range is the HIGHEST price inside the
// merged span. Concrete numbers, because this is money: the failure this replaces was selling an
// expensive period at a cheap period's price without anything on screen saying so.
import { describe, it, expect } from "vitest";
import { highestPerTier, tierPricesDiffer } from "./mergedRangePrice";
import { type SaleRangeResult } from "./saleRanges";

const R = (pax: number, sell: number, sellLocal?: number, note?: string): SaleRangeResult =>
  ({ pax, sell, ...(sellLocal !== undefined ? { sellLocal } : {}), ...(note ? { note } : {}) });

describe("D0 — a merged range is sold at the HIGHEST price inside the span", () => {
  it("takes the higher price when the merged periods differ", () => {
    const cheapJuly = [R(40, 665), R(10, 911)];
    const dearAugust = [R(40, 742), R(10, 998)];
    expect(highestPerTier([cheapJuly, dearAugust])).toEqual([R(40, 742), R(10, 998)]);
  });

  it("takes the higher price even when the DEAR period comes first — order never decides", () => {
    expect(highestPerTier([[R(40, 742)], [R(40, 665)]])).toEqual([R(40, 742)]);
  });

  it("never averages — the merged price is always one of the real periods' prices", () => {
    const out = highestPerTier([[R(40, 600)], [R(40, 800)]]);
    expect(out[0].sell).toBe(800);
    expect(out[0].sell).not.toBe(700); // the average, which must never appear
  });

  it("never keeps the FIRST date's price when a later period is dearer (the D0 defect)", () => {
    expect(highestPerTier([[R(40, 665)], [R(40, 742)]])[0].sell).not.toBe(665);
  });

  it("keeps the price unchanged when the merged periods cost the same", () => {
    expect(highestPerTier([[R(40, 665)], [R(40, 665)], [R(40, 665)]])).toEqual([R(40, 665)]);
  });

  it("an UNMERGED range (one candidate) returns exactly its own figures", () => {
    expect(highestPerTier([[R(40, 665, 611.5, "coach")]])).toEqual([R(40, 665, 611.5, "coach")]);
  });

  it("sell and sellLocal always come from the SAME departure — the currencies can never split", () => {
    expect(highestPerTier([[R(40, 665, 611.5)], [R(40, 742, 682.6)]])).toEqual([R(40, 742, 682.6)]);
  });

  it("resolves every pax tier on its own row — one tier never sets another tier's price", () => {
    const a = [R(40, 700), R(10, 1200)];
    const b = [R(40, 650), R(10, 1400)];
    expect(highestPerTier([a, b])).toEqual([R(40, 700), R(10, 1400)]);
  });

  it("skips a candidate whose tier row is missing or whose pax disagrees", () => {
    const base = [R(40, 700), R(10, 1200)];
    expect(highestPerTier([base, [R(35, 9999)]])).toEqual(base);
    expect(highestPerTier([base, []])).toEqual(base);
  });

  it("ties keep the EARLIEST candidate, so an equal-price merge reproduces the previous figure", () => {
    expect(highestPerTier([[R(40, 700, 640, "first")], [R(40, 700, 640, "later")]])[0].note).toBe("first");
  });

  it("no candidates → no prices; it never invents a figure", () => {
    expect(highestPerTier([])).toEqual([]);
  });

  it("returns copies — the caller's per-departure results are never mutated", () => {
    const july = [R(40, 665)];
    const out = highestPerTier([july, [R(40, 742)]]);
    out[0].sell = 1;
    expect(july[0].sell).toBe(665);
  });
});

describe("D0 — tierPricesDiffer is disclosure only, with NO tolerance", () => {
  it("is false for a single candidate and for identical candidates", () => {
    expect(tierPricesDiffer([[R(40, 665)]])).toBe(false);
    expect(tierPricesDiffer([[R(40, 665)], [R(40, 665)]])).toBe(false);
  });

  it("is true as soon as ANY tier differs by ANY amount — no hidden threshold", () => {
    expect(tierPricesDiffer([[R(40, 665), R(10, 900)], [R(40, 665), R(10, 900.01)]])).toBe(true);
  });
});
