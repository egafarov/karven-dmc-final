import { describe, it, expect } from "vitest";
import {
  coerceSaleRanges, saleRangesFromSnapshot, hasSaleRanges, assertCanApproveSaleRanges,
  stampSaleRangesApproval, makeSaleRanges, priceBlocksForDocument, type SaleRangeResult,
} from "./saleRanges";
import { applyPicksToSnapshot } from "./hotelOptions";

const R = (pax: number, sell: number, note?: string): SaleRangeResult => ({ pax, sell, ...(note ? { note } : {}) });
const goodSR = {
  window: { from: "2026-07-10", to: "2026-08-10" },
  derivedFromHotelRatesAt: "2026-07-26T08:00:00.000Z",
  ranges: [
    { from: "2026-07-10", to: "2026-07-20", results: [R(40, 665), R(10, 911, "Sprinter")] },
    { from: "2026-07-21", to: "2026-08-10", label: "shoulder", results: [R(40, 700)] },
  ],
};

describe("coerceSaleRanges — tolerant, additive, never throws", () => {
  it("round-trips a valid saleRanges (window + ranges + provenance)", () => {
    const sr = coerceSaleRanges(goodSR)!;
    expect(sr.window).toEqual({ from: "2026-07-10", to: "2026-08-10" });
    expect(sr.ranges).toHaveLength(2);
    expect(sr.ranges[0].results).toHaveLength(2);
    expect(sr.ranges[1].label).toBe("shoulder");
    expect(sr.derivedFromHotelRatesAt).toBe("2026-07-26T08:00:00.000Z");
  });

  it("absent / non-object → undefined", () => {
    for (const v of [undefined, null, 42, "x", []]) expect(coerceSaleRanges(v)).toBeUndefined();
  });

  it("malformed window → undefined (never throws)", () => {
    expect(coerceSaleRanges({ window: { from: "bad", to: "2026-08-10" }, ranges: goodSR.ranges })).toBeUndefined();
    expect(coerceSaleRanges({ window: { from: "2026-08-10", to: "2026-07-10" }, ranges: goodSR.ranges })).toBeUndefined();
    expect(coerceSaleRanges({ ranges: goodSR.ranges })).toBeUndefined();
  });

  it("drops ranges with bad dates / empty results; undefined if none survive", () => {
    const one = coerceSaleRanges({ window: goodSR.window, ranges: [
      { from: "2026-07-10", to: "2026-07-20", results: [R(40, 665)] },
      { from: "bad", to: "2026-07-25", results: [R(40, 665)] },      // bad from → dropped
      { from: "2026-07-21", to: "2026-07-25", results: [] },          // no usable price → dropped
      { from: "2026-07-30", to: "2026-07-20", results: [R(1, 1)] },   // from>to → dropped
    ] })!;
    expect(one.ranges).toHaveLength(1);
    expect(coerceSaleRanges({ window: goodSR.window, ranges: [{ from: "bad", to: "bad", results: [] }] })).toBeUndefined();
  });

  it("coerces result fields (pax/sell required, sellLocal/note optional) and trims labels", () => {
    const sr = coerceSaleRanges({ window: goodSR.window, ranges: [
      { from: "2026-07-10", to: "2026-07-20", label: "  peak  ", results: [
        { pax: 40, sell: 665, sellLocal: 611.5, note: "coach" },
        { pax: "x", sell: 700 },   // bad pax → dropped
        { pax: 10 },               // no sell → dropped
      ] },
    ] })!;
    expect(sr.ranges[0].label).toBe("peak");
    expect(sr.ranges[0].results).toHaveLength(1);
    expect(sr.ranges[0].results[0]).toEqual({ pax: 40, sell: 665, sellLocal: 611.5, note: "coach" });
  });

  it("saleRangesFromSnapshot reads the key off a snapshot (undefined when legacy/absent)", () => {
    expect(saleRangesFromSnapshot({ stays: [], tiers: [], saleRanges: goodSR })!.ranges).toHaveLength(2);
    expect(saleRangesFromSnapshot({ stays: [], tiers: [] })).toBeUndefined();
  });
});

describe("hasSaleRanges + owner-office authorization", () => {
  it("hasSaleRanges is true only when the key is present and non-null", () => {
    expect(hasSaleRanges({ saleRanges: goodSR })).toBe(true);
    expect(hasSaleRanges({ saleRanges: { junk: 1 } })).toBe(true); // present even if malformed (gate is strict)
    expect(hasSaleRanges({ stays: [] })).toBe(false);
    expect(hasSaleRanges({ saleRanges: null })).toBe(false);
    expect(hasSaleRanges(null)).toBe(false);
  });

  it("only Admin or Master may approve/save saleRanges", () => {
    for (const role of ["admin", "master"]) {
      expect(() => assertCanApproveSaleRanges(role, { saleRanges: goodSR })).not.toThrow();
    }
    for (const role of ["finance", "supervisor", "regular", "", "owner"]) {
      expect(() => assertCanApproveSaleRanges(role, { saleRanges: goodSR })).toThrow(/Admin or Master/);
    }
  });

  it("no saleRanges → any role may save (gate is a no-op)", () => {
    for (const role of ["admin", "master", "finance", "supervisor", "regular"]) {
      expect(() => assertCanApproveSaleRanges(role, { stays: [], tiers: [] })).not.toThrow();
    }
  });
});

describe("stampSaleRangesApproval — server-trusted provenance", () => {
  const actor = { userId: "u-1", officeId: "off-1", at: "2026-07-26T09:00:00.000Z" };

  it("stamps approvedBy / approvedByOffice / approvedAt and preserves the rest", () => {
    const input = { quoteNumber: "Q-1", saleRanges: { ...goodSR } };
    const out = stampSaleRangesApproval(input, actor) as Record<string, unknown>;
    const sr = out.saleRanges as Record<string, unknown>;
    expect(sr.approvedBy).toBe("u-1");
    expect(sr.approvedByOffice).toBe("off-1");
    expect(sr.approvedAt).toBe("2026-07-26T09:00:00.000Z");
    expect(sr.window).toEqual(goodSR.window);
    expect(out.quoteNumber).toBe("Q-1");
  });

  it("is a no-op without saleRanges and never mutates the input", () => {
    const legacy = { quoteNumber: "Q-2", stays: [] };
    expect(stampSaleRangesApproval(legacy, actor)).toBe(legacy);
    const input = { saleRanges: { ...goodSR } };
    stampSaleRangesApproval(input, actor);
    expect((input.saleRanges as Record<string, unknown>).approvedBy).toBeUndefined(); // input untouched
  });
});

describe("makeSaleRanges — pure assembly from approved ranges + price resolver", () => {
  it("builds from/to + optional label + per-range results via pricesFor", () => {
    const sr = makeSaleRanges(
      { from: "2026-07-10", to: "2026-08-10" },
      [{ start: "2026-07-10", end: "2026-07-20" }, { start: "2026-07-21", end: "2026-08-10", label: " shoulder " }],
      (r) => [R(40, r.start === "2026-07-10" ? 665 : 700)],
      "2026-07-26T08:00:00.000Z",
    );
    expect(sr.derivedFromHotelRatesAt).toBe("2026-07-26T08:00:00.000Z");
    expect(sr.ranges[0]).toEqual({ from: "2026-07-10", to: "2026-07-20", results: [R(40, 665)] });
    expect(sr.ranges[1].label).toBe("shoulder");
    expect(sr.ranges[1].results).toEqual([R(40, 700)]);
    expect(coerceSaleRanges(sr)).toBeTruthy(); // round-trips through the tolerant parser
  });
});

describe("priceBlocksForDocument — per-range blocks vs legacy single table", () => {
  it("returns one block per approved range (results sorted by pax desc)", () => {
    const blocks = priceBlocksForDocument({ saleRanges: goodSR }, []);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].from).toBe("2026-07-10");
    expect(blocks[0].results.map((r) => r.pax)).toEqual([40, 10]); // sorted desc
    expect(blocks[1].label).toBe("shoulder");
  });

  it("legacy (no saleRanges) → exactly one block with no date heading, sorted desc", () => {
    const blocks = priceBlocksForDocument({ stays: [] }, [R(10, 911), R(40, 665)]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].from).toBeUndefined();
    expect(blocks[0].results.map((r) => r.pax)).toEqual([40, 10]);
  });

  it("empty legacy results → single empty block (document shows 'on request')", () => {
    const blocks = priceBlocksForDocument({ stays: [] }, []);
    expect(blocks).toEqual([{ results: [] }]);
  });
});

describe("applyPicksToSnapshot preserves the approved saleRanges (quote → reservation)", () => {
  it("carries the top-level saleRanges verbatim into the reservation snapshot copy", () => {
    const snap = {
      stays: [{ hotelName: "Wyndham", hotelId: "h1", alts: [{ hotelId: "h2", hotelName: "Hilton" }] }],
      saleRanges: goodSR,
    };
    const out = applyPicksToSnapshot(snap, { 0: 1 }); // pick the alternate
    expect(out.saleRanges).toEqual(goodSR);                 // preserved unchanged
    expect((out.stays as { hotelName: string }[])[0].hotelName).toBe("Hilton"); // pick applied
  });
});
