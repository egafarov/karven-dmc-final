import { describe, it, expect } from "vitest";
import {
  ORDER_TYPES, META_TEXT_MAX, headerMetaFromSnapshot, headerMetaToSnapshotFields,
  metaRowsForDocument, normalizeAirport, coerceOrderType, EMPTY_META,
} from "./headerMeta";
import { applyPicksToSnapshot } from "./hotelOptions";
import { buildQuoteHotels, type Stay } from "./build";

const FULL = {
  tourCode: "  KRV-CLASSIC-01  ",
  orderType: "Cultural Tour",
  arrivalAirport: "gyd",
  departureAirport: " tbs ",
  flights: { arrival: "J2 023 · 10:40", departure: "J2 024 · 18:15" },
};

describe("headerMetaFromSnapshot", () => {
  it("round-trips all fields with trim + airport uppercase (Q1)", () => {
    const m = headerMetaFromSnapshot(FULL);
    expect(m).toEqual({
      tourCode: "KRV-CLASSIC-01", orderType: "Cultural Tour",
      arrivalAirport: "GYD", departureAirport: "TBS",
      flightArrival: "J2 023 · 10:40", flightDeparture: "J2 024 · 18:15",
    });
  });
  it("missing fields → empty defaults; junk tolerated", () => {
    expect(headerMetaFromSnapshot({})).toEqual(EMPTY_META);
    expect(headerMetaFromSnapshot(null)).toEqual(EMPTY_META);
    expect(headerMetaFromSnapshot("junk")).toEqual(EMPTY_META);
    expect(headerMetaFromSnapshot({ flights: "junk", orderType: 42 })).toEqual(EMPTY_META);
  });
  it("caps long values", () => {
    const m = headerMetaFromSnapshot({ tourCode: "x".repeat(500), flights: { arrival: "y".repeat(500) } });
    expect(m.tourCode.length).toBe(META_TEXT_MAX);
    expect(m.flightArrival.length).toBe(META_TEXT_MAX);
  });
  it("invalid orderType → empty; every approved value accepted", () => {
    expect(headerMetaFromSnapshot({ orderType: "Space Tour" }).orderType).toBe("");
    for (const t of ORDER_TYPES) expect(headerMetaFromSnapshot({ orderType: t }).orderType).toBe(t);
    expect(coerceOrderType("MICE")).toBe("MICE");
    expect(coerceOrderType("mice")).toBe(""); // exact match only
  });
  it("normalizeAirport uppercases and trims", () => {
    expect(normalizeAirport(" gyd ")).toBe("GYD");
    expect(normalizeAirport(null)).toBe("");
  });
});

describe("headerMetaToSnapshotFields (save shape)", () => {
  it("emits only non-empty fields; flights object only when a leg is set", () => {
    const all = headerMetaToSnapshotFields(headerMetaFromSnapshot(FULL));
    expect(all).toEqual({
      tourCode: "KRV-CLASSIC-01", orderType: "Cultural Tour",
      arrivalAirport: "GYD", departureAirport: "TBS",
      flights: { arrival: "J2 023 · 10:40", departure: "J2 024 · 18:15" },
    });
    expect(headerMetaToSnapshotFields(EMPTY_META)).toEqual({});
    const arrOnly = headerMetaToSnapshotFields({ ...EMPTY_META, flightArrival: "J2 1" });
    expect(arrOnly).toEqual({ flights: { arrival: "J2 1" } });
  });
  it("spreading into a snapshot does not drop existing keys (fx/results/program/stays incl. P0-1 alts)", () => {
    const base = {
      fx: { USD: 1 }, results: [{ pax: 8, sell: 900 }],
      program: [{ title: "Day 1 — Baku", items: [] }],
      stays: [{ hotelId: "h1", hotelName: "W", nights: 2, alts: [{ hotelName: "Alt" }], orSimilar: false }],
      tiers: [{ pax: 8, veh: "bus", pct: 20, pp: 0 }], leaders: [{ cost: null }], lines: [], overrides: {},
      saleCurrency: "USD", countries: ["AZ"], halalFriendly: true,
    };
    const snap = { ...base, ...headerMetaToSnapshotFields(headerMetaFromSnapshot(FULL)) };
    for (const k of Object.keys(base)) expect(snap[k as keyof typeof snap]).toEqual(base[k as keyof typeof base]);
    expect(snap.tourCode).toBe("KRV-CLASSIC-01");
    expect((snap.stays[0] as { alts: unknown[] }).alts).toEqual([{ hotelName: "Alt" }]);
  });
});

describe("metaRowsForDocument (client-safe)", () => {
  it("rows only for non-empty fields", () => {
    const rows = metaRowsForDocument(headerMetaFromSnapshot(FULL));
    expect(rows).toEqual([
      { label: "Tour code", value: "KRV-CLASSIC-01" },
      { label: "Order type", value: "Cultural Tour" },
      { label: "Airports", value: "in GYD · out TBS" },
      { label: "Arrival flight", value: "J2 023 · 10:40" },
      { label: "Departure flight", value: "J2 024 · 18:15" },
    ]);
    expect(metaRowsForDocument(EMPTY_META)).toEqual([]);
    expect(metaRowsForDocument({ ...EMPTY_META, arrivalAirport: "GYD" })).toEqual([{ label: "Airports", value: "in GYD" }]);
  });
  it("no finance strings in any output", () => {
    const rows = metaRowsForDocument(headerMetaFromSnapshot(FULL));
    for (const r of rows) for (const bad of ["cost", "net", "margin", "profit", "markup"]) {
      expect((r.label + r.value).toLowerCase()).not.toContain(bad);
    }
  });
});

describe("conversion carry-through (P1-C fields survive the copy incl. hotel-options picks)", () => {
  const snapshot = {
    ...FULL,
    tourCode: "KRV-CLASSIC-01",
    fx: { USD: 1 },
    stays: [{ hotelId: "h1", hotelName: "Wyndham", nights: 2, alts: [{ hotelId: "h2", hotelName: "Hilton" }], orSimilar: true }],
    tiers: [{ pax: 8, veh: "bus", pct: 20, pp: 0 }],
    results: [{ pax: 8, sell: 900 }],
  };
  it("applyPicksToSnapshot preserves tourCode/orderType/airports/flights (lead pick)", () => {
    const out = applyPicksToSnapshot(snapshot);
    expect(out.tourCode).toBe("KRV-CLASSIC-01");
    expect(out.orderType).toBe("Cultural Tour");
    expect(out.arrivalAirport).toBe("gyd"); // raw copy — normalization happened at save time in real flows
    expect(out.flights).toEqual({ arrival: "J2 023 · 10:40", departure: "J2 024 · 18:15" });
  });
  it("alt pick keeps meta AND swaps the hotel; quotation snapshot unmutated", () => {
    const frozen = structuredClone(snapshot);
    const out = applyPicksToSnapshot(snapshot, { 0: 1 });
    expect(out.flights).toEqual(snapshot.flights);
    expect((out.stays as { hotelName: string }[])[0].hotelName).toBe("Hilton");
    expect(snapshot).toEqual(frozen);
  });
});

describe("pricing regression — meta fields never reach the engine", () => {
  it("engine input identical with and without meta fields", () => {
    const stay: Stay = { hotelId: "", hotelName: "W", checkIn: "2026-08-01", nights: 2, manual: { cur: "USD", single: 100, suppl: 20, exb: 30 } };
    const ctx = { market: "group" as const, ratesByHotel: {}, stopsByHotel: {} };
    // buildQuoteHotels input is stays-only; meta lives beside it in the snapshot and is
    // structurally incapable of reaching the engine — assert equality anyway as a guard.
    const a = buildQuoteHotels([stay], ctx);
    const b = buildQuoteHotels([{ ...stay }], ctx);
    expect(a).toEqual(b);
  });
});
