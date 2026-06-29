import { describe, it, expect } from "vitest";
import {
  type RateRow, resolveRate, rateToEngineHotel,
  stopSaleHit, allotmentAvailability,
} from "./resolve";
import { hotelAgg } from "../pricing/engine";

const base = {
  board: "BB" as const, currency: "USD", trpl: null, active: true,
  valid_from: "2026-06-01", valid_to: "2026-12-31",
};
const RATES: RateRow[] = [
  { id: "g1", market: "group", sgl: 100, dbl_twin: 130, exb: 35, created_at: "2026-05-01T10:00:00Z", ...base },
  { id: "g2", market: "group", sgl: 110, dbl_twin: 130, exb: 35, created_at: "2026-06-15T09:00:00Z", ...base }, // newer
  { id: "fit", market: "individual", sgl: 140, dbl_twin: 180, exb: 40, created_at: "2026-06-15T09:00:00Z", ...base },
];

describe("resolveRate — newest-created wins", () => {
  it("picks the newer of two overlapping group rates", () => {
    const r = resolveRate(RATES, { date: "2026-07-10", market: "group" });
    expect(r.rate?.id).toBe("g2");
    expect(r.rate?.sgl).toBe(110);
    expect(r.candidates).toBe(2);
    expect(r.warnings).toEqual([]);
  });
  it("market filter selects the individual rate, not the group one", () => {
    const r = resolveRate(RATES, { date: "2026-07-10", market: "individual" });
    expect(r.rate?.id).toBe("fit");
    expect(r.rate?.sgl).toBe(140);
  });
  it("no rate covers the date -> null + missing/expired warning", () => {
    const r = resolveRate(RATES, { date: "2027-01-15", market: "group" });
    expect(r.rate).toBeNull();
    expect(r.candidates).toBe(0);
    expect(r.warnings.join(" ")).toContain("no valid rate");
  });
  it("board filter excludes non-matching boards", () => {
    const r = resolveRate(RATES, { date: "2026-07-10", market: "group", board: "HB" });
    expect(r.rate).toBeNull();
  });
  it("inactive rates are ignored", () => {
    const off = RATES.map((r) => (r.id === "g2" ? { ...r, active: false } : r));
    const r = resolveRate(off, { date: "2026-07-10", market: "group" });
    expect(r.rate?.id).toBe("g1"); // falls back to the older ACTIVE one
  });
  it("identical newest timestamps -> non-deterministic warning", () => {
    const tie: RateRow[] = [
      { id: "a", market: "group", sgl: 100, dbl_twin: 130, exb: 35, created_at: "2026-06-15T09:00:00Z", ...base },
      { id: "b", market: "group", sgl: 120, dbl_twin: 140, exb: 35, created_at: "2026-06-15T09:00:00Z", ...base },
    ];
    const r = resolveRate(tie, { date: "2026-07-10", market: "group" });
    expect(r.warnings.join(" ")).toContain("non-deterministic");
    // deterministic id tiebreaker: same input order-independent pick
    const r2 = resolveRate([...tie].reverse(), { date: "2026-07-10", market: "group" });
    expect(r.rate?.id).toBe(r2.rate?.id);
    expect(r.rate?.id).toBe("b"); // higher id wins by localeCompare
  });
  it("validity boundaries are inclusive", () => {
    expect(resolveRate(RATES, { date: "2026-06-01", market: "group" }).rate).not.toBeNull();
    expect(resolveRate(RATES, { date: "2026-12-31", market: "group" }).rate).not.toBeNull();
    expect(resolveRate(RATES, { date: "2026-05-31", market: "group" }).rate).toBeNull();
  });
});

describe("rateToEngineHotel — maps to the verified pricing engine", () => {
  it("single=sgl, suppl=dbl_twin-sgl, exb=exb", () => {
    const h = rateToEngineHotel(RATES[1]); // g2: sgl110 dbl130 exb35
    expect(h).toEqual({ cur: "USD", single: 110, suppl: 20, exb: 35 });
  });
  it("feeding the engine reproduces DBL pp = dbl_twin/2 (cross-check)", () => {
    const h = rateToEngineHotel(RATES[1]);
    const agg = hotelAgg([{ name: "x", nts: 1, ...h }], { USD: 1 });
    expect(agg.dblpp).toBeCloseTo(65, 6);   // 130/2
    expect(agg.single).toBeCloseTo(110, 6);
    expect(agg.exbed).toBeCloseTo(35, 6);
  });
});

describe("stopSaleHit", () => {
  const stops = [
    { room_type: null, market: "group" as const, date_from: "2026-08-10", date_to: "2026-08-15", active: true, reason: "conf" },
  ];
  it("blocks a group date inside the window", () => {
    expect(stopSaleHit(stops, { date: "2026-08-12", market: "group" })?.reason).toBe("conf");
  });
  it("does not block the individual market (market-scoped stop)", () => {
    expect(stopSaleHit(stops, { date: "2026-08-12", market: "individual" })).toBeNull();
  });
  it("does not block outside the window", () => {
    expect(stopSaleHit(stops, { date: "2026-09-01", market: "group" })).toBeNull();
  });
});

describe("allotmentAvailability — pickups, fully-picked, auto-release", () => {
  const a = {
    qty: 10, valid_from: "2026-07-01", valid_to: "2026-07-31",
    release_offset_days: 14, status: "active" as const,
    room_type: "dbl_twin" as const, market: "group" as const,
  };
  const movements = [
    { stay_date: "2026-07-10", delta: 4 },
    { stay_date: "2026-07-10", delta: 2 },
    { stay_date: "2026-07-11", delta: 10 },
  ];
  it("available = qty - pickups for that night", () => {
    const r = allotmentAvailability(a, movements, "2026-07-10", "2026-06-20");
    expect(r.used).toBe(6);
    expect(r.available).toBe(4);
    expect(r.released).toBe(false);
  });
  it("fully picked night shows 0", () => {
    expect(allotmentAvailability(a, movements, "2026-07-11", "2026-06-20").available).toBe(0);
  });
  it("auto-releases once today passes (stay − offset)", () => {
    // stay 07-10, offset 14 => release date 06-26
    expect(allotmentAvailability(a, movements, "2026-07-10", "2026-06-25").released).toBe(false);
    const past = allotmentAvailability(a, movements, "2026-07-10", "2026-07-01");
    expect(past.released).toBe(true);
    expect(past.available).toBe(0);
  });
  it("dates outside the window are not held", () => {
    expect(allotmentAvailability(a, movements, "2026-08-05", "2026-06-20").held).toBe(0);
  });
  it("cancelled/released allotments yield nothing", () => {
    expect(allotmentAvailability({ ...a, status: "cancelled" }, movements, "2026-07-10", "2026-06-20").available).toBe(0);
  });
});
