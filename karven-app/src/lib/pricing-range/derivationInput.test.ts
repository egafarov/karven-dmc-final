import { describe, it, expect } from "vitest";
import { buildItineraryHotelRates, defaultValidityWindow, type StayLike, type RateLike } from "./buildDerivationInput";
import { rangeHotelCost, rangeHotelCosts, type RangeStay } from "./rangeHotelCost";
import { type RateRow } from "../rates/resolve";

describe("S3b buildDerivationInput", () => {
  const stays: StayLike[] = [
    { hotelId: "h1", hotelName: "AZ Hotel", nights: 2, board: "BB" },
    { hotelId: "h2", hotelName: "GE Hotel", nights: 3, board: "any" },
    { hotelId: "", hotelName: "Manual stay", nights: 1 }, // no hotelId -> skipped
  ];
  const rates: RateLike[] = [
    { supplierId: "h1", market: "group", board: "BB", active: true, validFrom: "2026-01-01", validTo: "2026-06-30" },
    { supplierId: "h1", market: "group", board: "BB", active: true, validFrom: "2026-07-01", validTo: "2026-12-31" },
    { supplierId: "h1", market: "group", board: "HB", active: true, validFrom: "2026-01-01", validTo: "2026-12-31" }, // wrong board
    { supplierId: "h1", market: "individual", board: "BB", active: true, validFrom: "2026-01-01", validTo: "2026-12-31" }, // wrong market
    { supplierId: "h1", market: "group", board: "BB", active: false, validFrom: "2026-01-01", validTo: "2026-12-31" }, // inactive
    { supplierId: "h2", market: "group", board: "HB", active: true, validFrom: "2026-01-01", validTo: "2026-12-31" }, // h2 board='any' keeps it
    { supplierId: "h9", market: "group", board: "BB", active: true, validFrom: "2026-01-01", validTo: "2026-12-31" }, // other hotel
  ];

  it("groups only active, market- and board-matching rates per REAL-hotel stay (manual skipped)", () => {
    const out = buildItineraryHotelRates(stays, rates, "group");
    expect(out.map((h) => h.hotelId)).toEqual(["h1", "h2"]);
    expect(out[0].windows).toEqual([
      { validFrom: "2026-01-01", validTo: "2026-06-30" },
      { validFrom: "2026-07-01", validTo: "2026-12-31" },
    ]);
    expect(out[1].windows).toEqual([{ validFrom: "2026-01-01", validTo: "2026-12-31" }]); // 'any' board keeps all boards
  });

  it("defaultValidityWindow = [start, start + validityDays]; null on a bad start", () => {
    expect(defaultValidityWindow("2026-06-01", 30)).toEqual({ start: "2026-06-01", end: "2026-07-01" });
    expect(defaultValidityWindow("2026-06-01", 0)).toEqual({ start: "2026-06-01", end: "2026-06-01" });
    expect(defaultValidityWindow(null, 30)).toBeNull();
    expect(defaultValidityWindow("bad", 30)).toBeNull();
  });
});

const rr = (o: Partial<RateRow> & { id: string }): RateRow => ({
  market: "group", board: "BB", currency: "USD", sgl: 100, dbl_twin: 160, trpl: null, exb: 40,
  valid_from: "2026-01-01", valid_to: "2026-12-31", active: true, created_at: "2026-01-01T00:00:00Z", ...o,
});

describe("S3b rangeHotelCost (uses the EXISTING engine hotelAgg - no engine math re-implemented)", () => {
  const fx = { USD: 1 };
  const stays: RangeStay[] = [{ hotelId: "h1", hotelName: "A", nights: 2, board: "BB" }];
  const ratesByHotel = {
    h1: [
      rr({ id: "r1", valid_from: "2026-06-01", valid_to: "2026-06-30", sgl: 100, dbl_twin: 160 }), // dbl pp/night = 80
      rr({ id: "r2", valid_from: "2026-07-01", valid_to: "2026-07-31", sgl: 150, dbl_twin: 240 }), // dbl pp/night = 120
    ],
  };

  it("computes the hotel dbl-pp cost per range and the delta vs the first range", () => {
    const ranges = [
      { start: "2026-06-01", end: "2026-06-30" },
      { start: "2026-07-01", end: "2026-07-31" },
    ];
    const out = rangeHotelCosts(ranges, stays, ratesByHotel, fx, "group");
    expect(out[0].hotelDblPpUSD).toBe(160); // 2 nights * (160/2)
    expect(out[1].hotelDblPpUSD).toBe(240); // 2 nights * (240/2)
    expect(out[0].deltaVsFirstUSD).toBe(0);
    expect(out[1].deltaVsFirstUSD).toBe(80);
    expect(out[0].missing).toEqual([]);
  });

  it("flags a hotel with no rate at the representative date (contributes to the hard-block)", () => {
    const c = rangeHotelCost({ start: "2026-09-01", end: "2026-09-30" }, stays, ratesByHotel, fx, "group");
    expect(c.missing).toEqual(["A"]);
    expect(c.hotelDblPpUSD).toBe(0);
  });
});
