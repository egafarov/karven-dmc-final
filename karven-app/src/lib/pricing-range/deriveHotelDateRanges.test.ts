import { describe, it, expect } from "vitest";
import { deriveHotelDateRanges, type ItineraryHotelRates } from "./deriveHotelDateRanges";
import { areAdjacent } from "./dateRange";

const win = { start: "2026-06-01", end: "2026-08-31" };

describe("S3b deriveHotelDateRanges - hotel rate-break derivation (HOTEL-ONLY, validity window)", () => {
  it("single hotel, one rate covering the whole window -> one covered range", () => {
    const hotels: ItineraryHotelRates[] = [
      { hotelId: "h1", hotelName: "Hotel A", nights: 2, windows: [{ validFrom: "2026-01-01", validTo: "2026-12-31" }] },
    ];
    const d = deriveHotelDateRanges(hotels, win);
    expect(d.ok).toBe(true);
    expect(d.ranges).toHaveLength(1);
    expect(d.ranges[0]).toMatchObject({ start: "2026-06-01", end: "2026-08-31", covered: true });
    expect(d.fullyCovered).toBe(true);
  });

  it("single hotel with a mid-window season break -> two ADJACENT covered ranges", () => {
    const hotels: ItineraryHotelRates[] = [
      { hotelId: "h1", hotelName: "Hotel A", nights: 2, windows: [
        { validFrom: "2026-01-01", validTo: "2026-07-14" },
        { validFrom: "2026-07-15", validTo: "2026-12-31" },
      ] },
    ];
    const d = deriveHotelDateRanges(hotels, win);
    expect(d.ranges.map((r) => [r.start, r.end])).toEqual([
      ["2026-06-01", "2026-07-14"],
      ["2026-07-15", "2026-08-31"],
    ]);
    // adjacency: the first ends the day BEFORE the second begins (a shared 15 Jul would be wrong)
    expect(areAdjacent(d.ranges[0], d.ranges[1])).toBe(true);
    expect(d.fullyCovered).toBe(true);
  });

  it("two hotels with DIFFERENT breaks -> UNION of breaks (multi-country technical breaks exposed)", () => {
    const hotels: ItineraryHotelRates[] = [
      { hotelId: "h1", hotelName: "AZ Hotel", nights: 3, windows: [
        { validFrom: "2026-01-01", validTo: "2026-06-30" },
        { validFrom: "2026-07-01", validTo: "2026-12-31" },
      ] },
      { hotelId: "h2", hotelName: "GE Hotel", nights: 2, windows: [
        { validFrom: "2026-01-01", validTo: "2026-07-31" },
        { validFrom: "2026-08-01", validTo: "2026-12-31" },
      ] },
    ];
    const d = deriveHotelDateRanges(hotels, win);
    expect(d.ranges.map((r) => r.start)).toEqual(["2026-06-01", "2026-07-01", "2026-08-01"]);
    expect(d.ranges.map((r) => r.end)).toEqual(["2026-06-30", "2026-07-31", "2026-08-31"]);
    expect(d.fullyCovered).toBe(true);
  });

  it("HARD-BLOCK (F4): a hotel rate GAP inside the window flags a missing rate and blocks", () => {
    const hotels: ItineraryHotelRates[] = [
      { hotelId: "h1", hotelName: "Gap Hotel", nights: 2, windows: [
        { validFrom: "2026-01-01", validTo: "2026-06-30" },
        { validFrom: "2026-08-01", validTo: "2026-12-31" }, // July gap
      ] },
    ];
    const d = deriveHotelDateRanges(hotels, win);
    const july = d.ranges.find((r) => r.start === "2026-07-01");
    expect(july?.covered).toBe(false);
    expect(july?.hotelsMissingRate).toContain("Gap Hotel");
    expect(d.fullyCovered).toBe(false);
    expect(d.missingRateHotels).toContain("Gap Hotel");
  });

  it("HARD-BLOCK (F4): a hotel with NO rates at all is missing across every range", () => {
    const hotels: ItineraryHotelRates[] = [{ hotelId: "h1", hotelName: "No-rate Hotel", nights: 1, windows: [] }];
    const d = deriveHotelDateRanges(hotels, win);
    expect(d.fullyCovered).toBe(false);
    expect(d.ranges.every((r) => r.hotelsMissingRate.includes("No-rate Hotel"))).toBe(true);
  });

  it("HOTEL-ONLY: only hotels are inputs, so transport/guide/museum/restaurant cannot split ranges", () => {
    // The derivation input carries ONLY hotels. One covering rate -> ONE range, no matter how
    // many non-hotel lines the quote holds (they are date-agnostic engine lines, never inputs here).
    const hotels: ItineraryHotelRates[] = [
      { hotelId: "h1", hotelName: "Hotel A", nights: 2, windows: [{ validFrom: "2026-05-01", validTo: "2026-09-30" }] },
    ];
    expect(deriveHotelDateRanges(hotels, win).ranges).toHaveLength(1);
  });

  it("no hotels -> a single range over the whole window (no split, nothing to block)", () => {
    const d = deriveHotelDateRanges([], win);
    expect(d.ranges).toEqual([{ start: "2026-06-01", end: "2026-08-31", hotelsMissingRate: [], covered: true }]);
    expect(d.fullyCovered).toBe(true);
  });

  it("invalid window -> ok:false and no ranges", () => {
    expect(deriveHotelDateRanges([], { start: "2026-08-31", end: "2026-06-01" }).ok).toBe(false);
    expect(deriveHotelDateRanges([], { start: "nope", end: "2026-06-01" }).ok).toBe(false);
  });

  it("breaks exactly at the window edges create no empty ranges", () => {
    const hotels: ItineraryHotelRates[] = [
      { hotelId: "h1", hotelName: "Edge", nights: 1, windows: [
        { validFrom: "2026-01-01", validTo: "2026-05-31" }, // day-after = window.start -> not a cut
        { validFrom: "2026-06-01", validTo: "2026-08-31" },
        { validFrom: "2026-09-01", validTo: "2026-12-31" }, // validFrom > window.end -> not a cut
      ] },
    ];
    const d = deriveHotelDateRanges(hotels, win);
    expect(d.ranges).toHaveLength(1);
    expect(d.ranges[0]).toMatchObject({ start: "2026-06-01", end: "2026-08-31", covered: true });
  });

  it("derived ranges PARTITION the window with no overlaps or gaps", () => {
    const hotels: ItineraryHotelRates[] = [
      { hotelId: "h1", hotelName: "A", nights: 1, windows: [
        { validFrom: "2026-01-01", validTo: "2026-06-30" },
        { validFrom: "2026-07-01", validTo: "2026-12-31" },
      ] },
    ];
    const d = deriveHotelDateRanges(hotels, win);
    expect(d.ranges[0].start).toBe(win.start);
    expect(d.ranges[d.ranges.length - 1].end).toBe(win.end);
    for (let i = 1; i < d.ranges.length; i++) expect(areAdjacent(d.ranges[i - 1], d.ranges[i])).toBe(true);
  });
});
