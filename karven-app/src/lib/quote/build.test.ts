import { describe, it, expect } from "vitest";
import { type Stay, type QuoteContext, buildQuoteHotels, addDaysStr } from "./build";
import type { RateRow, StopSaleRow } from "../rates/resolve";
import { hotelAgg } from "../pricing/engine";

const rate = (o: Partial<RateRow> & Pick<RateRow, "id" | "sgl" | "dbl_twin" | "exb" | "valid_from" | "valid_to" | "created_at">): RateRow => ({
  market: "group", board: "BB", currency: "USD", trpl: null, active: true, ...o,
});

describe("addDaysStr", () => {
  it("adds UTC days and crosses month end", () => {
    expect(addDaysStr("2026-07-10", 0)).toBe("2026-07-10");
    expect(addDaysStr("2026-07-10", 2)).toBe("2026-07-12");
    expect(addDaysStr("2026-07-31", 1)).toBe("2026-08-01");
  });
});

describe("buildQuoteHotels — per-night resolution", () => {
  const ctx: QuoteContext = {
    market: "group",
    ratesByHotel: {
      h: [rate({ id: "r1", sgl: 110, dbl_twin: 130, exb: 35, valid_from: "2026-06-01", valid_to: "2026-12-31", created_at: "2026-06-15T09:00:00Z" })],
    },
    stopsByHotel: {},
  };

  it("3 nights one rate -> 3 engine rows; hotelAgg matches hand math", () => {
    const stays: Stay[] = [{ hotelId: "h", hotelName: "H", checkIn: "2026-07-10", nights: 3 }];
    const built = buildQuoteHotels(stays, ctx);
    expect(built.hotels).toHaveLength(3);
    expect(built.nights.map((n) => n.date)).toEqual(["2026-07-10", "2026-07-11", "2026-07-12"]);
    expect(built.warnings).toEqual([]);
    // single 110, suppl 20, exb 35, 3 nights, USD
    const agg = hotelAgg(built.hotels, { USD: 1 });
    expect(agg.dblpp).toBeCloseTo(195, 6);   // 3 × (110+20)/2 = 3×65
    expect(agg.single).toBeCloseTo(330, 6);  // 3×110
    expect(agg.exbed).toBeCloseTo(105, 6);   // 3×35
    expect(agg.nights).toBe(3);
    expect(built.nights.every((n) => n.source === "catalogue")).toBe(true);
  });

  it("rate changes mid-stay -> per-night picks each period + warning", () => {
    const ctx2: QuoteContext = {
      market: "group",
      ratesByHotel: {
        h: [
          rate({ id: "A", sgl: 100, dbl_twin: 130, exb: 35, valid_from: "2026-06-01", valid_to: "2026-07-10", created_at: "2026-05-01T09:00:00Z" }),
          rate({ id: "B", sgl: 120, dbl_twin: 150, exb: 40, valid_from: "2026-07-11", valid_to: "2026-12-31", created_at: "2026-05-02T09:00:00Z" }),
        ],
      },
      stopsByHotel: {},
    };
    const built = buildQuoteHotels([{ hotelId: "h", hotelName: "H", checkIn: "2026-07-10", nights: 2 }], ctx2);
    expect(built.nights.map((n) => n.single)).toEqual([100, 120]);
    expect(built.warnings.join(" ")).toContain("rate changes mid-stay");
  });

  it("stop-sale night raises a warning", () => {
    const stops: StopSaleRow[] = [{ room_type: null, market: "group", date_from: "2026-07-10", date_to: "2026-07-10", active: true, reason: "conf" }];
    const built = buildQuoteHotels(
      [{ hotelId: "h", hotelName: "H", checkIn: "2026-07-10", nights: 2 }],
      { ...ctx, stopsByHotel: { h: stops } },
    );
    expect(built.nights[0].stopped).toBe(true);
    expect(built.nights[1].stopped).toBe(false);
    expect(built.warnings.join(" ")).toContain("STOP-SALE on 2026-07-10");
  });

  it("manual fallback when hotel not in catalogue", () => {
    const stays: Stay[] = [{ hotelId: "", hotelName: "Off-catalogue Inn", checkIn: "2026-07-10", nights: 1, manual: { cur: "USD", single: 90, suppl: 15, exb: 25 } }];
    const built = buildQuoteHotels(stays, ctx);
    expect(built.nights[0].source).toBe("manual");
    expect(built.nights[0].single).toBe(90);
    expect(built.warnings).toEqual([]); // no hotelId => silent manual stay
  });

  it("catalogue hotel but a night outside validity falls back to manual + warns", () => {
    const stays: Stay[] = [{ hotelId: "h", hotelName: "H", checkIn: "2027-02-01", nights: 1, manual: { cur: "USD", single: 99, suppl: 11, exb: 22 } }];
    const built = buildQuoteHotels(stays, ctx);
    expect(built.nights[0].source).toBe("manual");
    expect(built.warnings.join(" ")).toContain("no catalogue rate");
  });

  it("no rate and no manual -> priced 0 + warning", () => {
    const built = buildQuoteHotels([{ hotelId: "h", hotelName: "H", checkIn: "2027-02-01", nights: 1 }], ctx);
    expect(built.nights[0].source).toBe("none");
    expect(built.nights[0].single).toBe(0);
    expect(built.warnings.join(" ")).toContain("no rate for 2027-02-01");
  });

  it("multi-currency stays aggregate via FX", () => {
    const ctx3: QuoteContext = {
      market: "group",
      ratesByHotel: {
        az: [rate({ id: "az", currency: "AZN", sgl: 200, dbl_twin: 240, exb: 80, valid_from: "2026-06-01", valid_to: "2026-12-31", created_at: "2026-06-01T09:00:00Z" })],
      },
      stopsByHotel: {},
    };
    const built = buildQuoteHotels([{ hotelId: "az", hotelName: "Baku", checkIn: "2026-07-10", nights: 1 }], ctx3);
    const agg = hotelAgg(built.hotels, { USD: 1, AZN: 2 });
    // single 200 AZN /2 = 100 ; dblpp (240/2=120 AZN)/2 = 60 ; exb 80/2 = 40
    expect(agg.single).toBeCloseTo(100, 6);
    expect(agg.dblpp).toBeCloseTo(60, 6);
    expect(agg.exbed).toBeCloseTo(40, 6);
  });
});
