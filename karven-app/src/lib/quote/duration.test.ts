import { describe, it, expect } from "vitest";
import {
  parseTourDuration, inferLegacyTourDuration, durationFromProgramme,
  daysFromNights, nightsFromDays, deriveDeparture, normalizeNights,
  dateSpanNights, analyzeDurationDrift, resolveSaveSource, DurationError,
  type TourDurationSource,
} from "./duration";

const snap = (td: unknown) => ({ tourDuration: td, program: [], stays: [] });

describe("parseTourDuration (load-only)", () => {
  it("parses each valid source", () => {
    for (const source of ["constructor", "template", "manual", "legacy"] as TourDurationSource[]) {
      expect(parseTourDuration(snap({ nights: 4, source }))).toEqual({ nights: 4, source });
    }
  });
  it("accepts nights > 30 (no upper cap)", () => {
    expect(parseTourDuration(snap({ nights: 44, source: "manual" }))).toEqual({ nights: 44, source: "manual" });
  });
  it("returns null for malformed / missing / invalid", () => {
    expect(parseTourDuration(null)).toBeNull();
    expect(parseTourDuration({})).toBeNull();
    expect(parseTourDuration(snap(null))).toBeNull();
    expect(parseTourDuration(snap({ nights: 4 }))).toBeNull();
    expect(parseTourDuration(snap({ nights: 4, source: "hotel" }))).toBeNull();
    expect(parseTourDuration(snap({ nights: 0, source: "manual" }))).toBeNull();
    expect(parseTourDuration(snap({ nights: -3, source: "manual" }))).toBeNull();
    expect(parseTourDuration(snap({ nights: 2.5, source: "manual" }))).toBeNull();
  });
});

describe("inferLegacyTourDuration (legacy load fallback)", () => {
  it("programme precedence (days - 1)", () => {
    expect(inferLegacyTourDuration({ programmeDays: 5, startDate: "2026-07-10", endDate: "2026-07-30", stayNights: 9 }))
      .toEqual({ nights: 4, source: "legacy" });
  });
  it("date-span fallback when programme < 2 days", () => {
    expect(inferLegacyTourDuration({ programmeDays: 1, startDate: "2026-07-10", endDate: "2026-07-13", stayNights: 9 }))
      .toEqual({ nights: 3, source: "legacy" });
  });
  it("stay-night fallback when no programme/dates", () => {
    expect(inferLegacyTourDuration({ programmeDays: 1, startDate: null, endDate: null, stayNights: 6 }))
      .toEqual({ nights: 6, source: "legacy" });
  });
  it("final fallback of 1", () => {
    expect(inferLegacyTourDuration({})).toEqual({ nights: 1, source: "legacy" });
    expect(inferLegacyTourDuration({ programmeDays: 1, startDate: "bad", endDate: "x", stayNights: 0 }))
      .toEqual({ nights: 1, source: "legacy" });
  });
  it("never throws on malformed input", () => {
    expect(() => inferLegacyTourDuration({
      programmeDays: NaN as unknown as number, startDate: 123 as unknown as string,
    })).not.toThrow();
  });
});

describe("durationFromProgramme / nightsFromDays (no clamp)", () => {
  it("2 days -> 1 night", () => {
    expect(durationFromProgramme(2)).toBe(1);
    expect(nightsFromDays(2)).toBe(1);
  });
  it("one_day_programme_returns_zero_nights", () => {
    expect(durationFromProgramme(1)).toBe(0);
    expect(nightsFromDays(1)).toBe(0);
  });
  it("no_silent_one_to_two_day_clamp", () => {
    expect(durationFromProgramme(1)).not.toBe(1);
    expect(nightsFromDays(1)).not.toBe(1);
  });
});

describe("daysFromNights", () => {
  it("nights + 1", () => {
    expect(daysFromNights(1)).toBe(2);
    expect(daysFromNights(30)).toBe(31);
    expect(daysFromNights(44)).toBe(45);
  });
});

describe("deriveDeparture (UTC date-only)", () => {
  it("arrival + nights (incl. 0)", () => {
    expect(deriveDeparture("2026-07-10", 4)).toBe("2026-07-14");
    expect(deriveDeparture("2026-07-10", 0)).toBe("2026-07-10");
  });
  it("crosses month boundary", () => {
    expect(deriveDeparture("2026-07-30", 3)).toBe("2026-08-02");
  });
  it("crosses year boundary", () => {
    expect(deriveDeparture("2026-12-30", 3)).toBe("2027-01-02");
  });
  it("handles leap-year boundary", () => {
    expect(deriveDeparture("2028-02-28", 1)).toBe("2028-02-29");
  });
  it("invalid arrival -> null", () => {
    expect(deriveDeparture(null, 4)).toBeNull();
    expect(deriveDeparture(undefined, 4)).toBeNull();
    expect(deriveDeparture("", 4)).toBeNull();
    expect(deriveDeparture("2026-13-01", 4)).toBeNull();
    expect(deriveDeparture("2026-02-30", 4)).toBeNull();
    expect(deriveDeparture("10/07/2026", 4)).toBeNull();
  });
  it("invalid nights -> null", () => {
    expect(deriveDeparture("2026-07-10", NaN)).toBeNull();
    expect(deriveDeparture("2026-07-10", 2.5)).toBeNull();
    expect(deriveDeparture("2026-07-10", -1)).toBeNull();
  });
});

describe("normalizeNights (min 1, no upper cap)", () => {
  it("accepts valid values incl. > 30 and numeric strings", () => {
    expect(normalizeNights(1)).toBe(1);
    expect(normalizeNights(30)).toBe(30);
    expect(normalizeNights(44)).toBe(44); // duration_over_30_allowed
    expect(normalizeNights("4")).toBe(4);
  });
  it("rejects invalid values", () => {
    expect(() => normalizeNights(0)).toThrow(DurationError);
    expect(() => normalizeNights(-2)).toThrow();
    expect(() => normalizeNights(2.5)).toThrow();
    expect(() => normalizeNights(NaN)).toThrow();
    expect(() => normalizeNights(Infinity)).toThrow();
    expect(() => normalizeNights("abc")).toThrow();
    expect(() => normalizeNights(null)).toThrow();
    expect(() => normalizeNights(undefined)).toThrow();
    expect(() => normalizeNights("")).toThrow();
  });
});

describe("dateSpanNights", () => {
  it("valid range", () => {
    expect(dateSpanNights("2026-07-10", "2026-07-13")).toBe(3);
  });
  it("zero span -> null", () => {
    expect(dateSpanNights("2026-07-10", "2026-07-10")).toBeNull();
  });
  it("negative span -> null", () => {
    expect(dateSpanNights("2026-07-13", "2026-07-10")).toBeNull();
  });
  it("invalid -> null", () => {
    expect(dateSpanNights(null, "2026-07-13")).toBeNull();
    expect(dateSpanNights("2026-07-10", null)).toBeNull();
    expect(dateSpanNights("bad", "2026-07-13")).toBeNull();
    expect(dateSpanNights("2026-02-30", "2026-07-13")).toBeNull();
  });
});

describe("analyzeDurationDrift", () => {
  const base = { nights: 4, programmeDays: 5, stayNights: 4, hasHotels: true };
  it("exact match -> no notices", () => {
    expect(analyzeDurationDrift(base)).toEqual([]);
  });
  it("hotels_under -> info", () => {
    expect(analyzeDurationDrift({ ...base, stayNights: 3 }))
      .toContainEqual(expect.objectContaining({ code: "hotels_under", level: "info" }));
  });
  it("hotels_over -> warning", () => {
    expect(analyzeDurationDrift({ ...base, stayNights: 6 }))
      .toContainEqual(expect.objectContaining({ code: "hotels_over", level: "warning" }));
  });
  it("no_hotels -> info", () => {
    expect(analyzeDurationDrift({ ...base, hasHotels: false, stayNights: 0 }))
      .toContainEqual(expect.objectContaining({ code: "no_hotels", level: "info" }));
  });
  it("long_duration -> warning, not blocked", () => {
    const n = analyzeDurationDrift({ nights: 44, programmeDays: 45, stayNights: 44, hasHotels: true });
    expect(n).toContainEqual(expect.objectContaining({ code: "long_duration", level: "warning" }));
    expect(n.map((x) => x.code)).not.toContain("invalid_duration");
  });
  it("programme_days_mismatch -> warning", () => {
    expect(analyzeDurationDrift({ ...base, programmeDays: 7 }))
      .toContainEqual(expect.objectContaining({ code: "programme_days_mismatch", level: "warning" }));
  });
  it("invalid_duration -> error", () => {
    expect(analyzeDurationDrift({ nights: 0, programmeDays: 1, stayNights: 0, hasHotels: false }))
      .toContainEqual(expect.objectContaining({ code: "invalid_duration", level: "error" }));
  });
});

describe("resolveSaveSource (provenance)", () => {
  it("new sources map directly", () => {
    expect(resolveSaveSource(null, "new-manual")).toBe("manual");
    expect(resolveSaveSource(null, "new-template")).toBe("template");
    expect(resolveSaveSource(null, "new-constructor")).toBe("constructor");
  });
  it("legacy stays legacy when untouched", () => {
    expect(resolveSaveSource(null, "legacy-untouched")).toBe("legacy");
    expect(resolveSaveSource("legacy", "legacy-untouched")).toBe("legacy");
  });
  it("legacy -> manual on a duration-affecting edit", () => {
    expect(resolveSaveSource("legacy", "legacy-edited")).toBe("manual");
  });
  it("modern edit keeps provenance", () => {
    expect(resolveSaveSource("template", "modern-edit")).toBe("template");
    expect(resolveSaveSource("constructor", "modern-edit")).toBe("constructor");
    expect(resolveSaveSource("manual", "modern-edit")).toBe("manual");
  });
});
