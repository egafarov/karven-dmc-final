// D0 (Revisor MAJOR-1) — the approval/save block on a night the engine could not price must not
// hang on a warning STRING. A warning is prose; somebody will reword it, and a money guard that a
// reword silently switches off is not a guard. These tests exercise the real producer
// (`buildQuoteHotels`) with a missing / expired rate and prove the structured detector still fires.
import { describe, it, expect } from "vitest";
import { buildQuoteHotels, unpricedNights, type QuoteContext, type Stay } from "./build";
import { type RateRow } from "../rates/resolve";

const rate = (o: Partial<RateRow> & Pick<RateRow, "id" | "sgl" | "dbl_twin" | "exb" | "valid_from" | "valid_to" | "created_at">): RateRow => ({
  market: "group", board: "BB", currency: "USD", trpl: null, active: true, ...o,
});

const ctx = (rates: RateRow[]): QuoteContext => ({
  market: "group",
  ratesByHotel: { "hotel-a": rates },
  stopsByHotel: {},
});

const stay = (checkIn: string, nights: number, manual?: Stay["manual"]): Stay => ({
  hotelId: "hotel-a", hotelName: "Test Hotel", checkIn, nights, ...(manual ? { manual } : {}),
});

const covering = rate({ id: "r1", sgl: 200, dbl_twin: 120, exb: 60, valid_from: "2026-08-01", valid_to: "2026-08-31", created_at: "2026-01-01" });

describe("D0 MAJOR-1 — an unpriced night is detected from structure, not from wording", () => {
  it("names every night the catalogue could not cover", () => {
    // the stay runs 30 Aug -> 2 Sep, the rate stops on 31 Aug: two nights fall outside it
    const built = buildQuoteHotels([stay("2026-08-30", 4)], ctx([covering]));
    expect(unpricedNights(built)).toEqual(["2026-09-01", "2026-09-02"]);
  });

  it("keeps detecting them when EVERY warning string is thrown away", () => {
    // this is the whole point: the producer may reword or even drop its prose, and the guard holds
    const built = buildQuoteHotels([stay("2026-08-30", 4)], ctx([covering]));
    expect(unpricedNights({ ...built, warnings: [] })).toEqual(["2026-09-01", "2026-09-02"]);
  });

  it("the engine really did price those nights at 0 — the reason the guard exists", () => {
    const built = buildQuoteHotels([stay("2026-08-30", 4)], ctx([covering]));
    const outside = built.hotels.filter((h) => h.name.endsWith("2026-09-01") || h.name.endsWith("2026-09-02"));
    expect(outside).toHaveLength(2);
    for (const h of outside) expect(h.single + h.suppl + h.exb).toBe(0);
  });

  it("an EXPIRED rate counts the same as a missing one", () => {
    const expired = rate({ id: "r2", sgl: 200, dbl_twin: 120, exb: 60, valid_from: "2025-08-01", valid_to: "2025-08-31", created_at: "2025-01-01" });
    expect(unpricedNights(buildQuoteHotels([stay("2026-08-10", 2)], ctx([expired])))).toEqual(["2026-08-10", "2026-08-11"]);
  });

  it("a fully covered stay reports nothing", () => {
    expect(unpricedNights(buildQuoteHotels([stay("2026-08-10", 3)], ctx([covering])))).toEqual([]);
  });

  it("a manual price is NOT an unpriced night — it is a real price the operator typed", () => {
    const built = buildQuoteHotels([stay("2026-12-01", 2, { cur: "USD", single: 150, suppl: 40, exb: 30 })], ctx([covering]));
    expect(unpricedNights(built)).toEqual([]);
    expect(built.warnings.join(" ")).toContain("manual price"); // the prose is still there, just not load-bearing
  });

  it("reports the dates of a stay with no hotel at all only when there is no manual price either", () => {
    const noHotel: Stay = { hotelId: "", hotelName: "Own arrangement", checkIn: "2026-08-10", nights: 2 };
    expect(unpricedNights(buildQuoteHotels([noHotel], ctx([covering])))).toEqual(["2026-08-10", "2026-08-11"]);
  });
});
