import { describe, it, expect } from "vitest";
import {
  DRAFT_COUNTRY_CODES, NIGHTS_MIN, NIGHTS_MAX,
  daysFromNights, normalizeNights, coerceNightsOrNull,
  normalizeCountries, nightsFromDateSpan, draftSummary,
} from "./drafts";

describe("constructor draft metadata", () => {
  it("constants match the app's canonical set", () => {
    expect(DRAFT_COUNTRY_CODES).toEqual(["AZ", "GE", "AM", "TR"]);
    expect([NIGHTS_MIN, NIGHTS_MAX]).toEqual([1, 30]);
  });

  it("daysFromNights = nights + 1 (tourism rule)", () => {
    expect(daysFromNights(1)).toBe(2);
    expect(daysFromNights(4)).toBe(5);
    expect(daysFromNights(30)).toBe(31);
  });

  it("daysFromNights rejects out-of-range / non-integer / nullish", () => {
    expect(daysFromNights(0)).toBeNull();
    expect(daysFromNights(-3)).toBeNull();
    expect(daysFromNights(31)).toBeNull();
    expect(daysFromNights(2.5)).toBeNull();
    expect(daysFromNights(null)).toBeNull();
    expect(daysFromNights(undefined)).toBeNull();
  });

  it("normalizeNights accepts 1..30 (coercing strings), throws otherwise", () => {
    expect(normalizeNights(1)).toBe(1);
    expect(normalizeNights(30)).toBe(30);
    expect(normalizeNights("4")).toBe(4);
    expect(() => normalizeNights(0)).toThrow();
    expect(() => normalizeNights(-1)).toThrow();
    expect(() => normalizeNights(31)).toThrow();
    expect(() => normalizeNights("abc")).toThrow();
    expect(() => normalizeNights(null)).toThrow();
  });

  it("coerceNightsOrNull: null/empty => null; otherwise validated", () => {
    expect(coerceNightsOrNull(null)).toBeNull();
    expect(coerceNightsOrNull(undefined)).toBeNull();
    expect(coerceNightsOrNull("")).toBeNull();
    expect(coerceNightsOrNull(4)).toBe(4);
    expect(coerceNightsOrNull("6")).toBe(6);
    expect(() => coerceNightsOrNull(0)).toThrow();
    expect(() => coerceNightsOrNull(31)).toThrow();
  });

  it("normalizeCountries: uppercases, trims, dedupes, drops invalid, preserves order", () => {
    expect(normalizeCountries(["AZ", "GE"])).toEqual(["AZ", "GE"]);
    expect(normalizeCountries([" az ", "ge"])).toEqual(["AZ", "GE"]);
    expect(normalizeCountries(["AZ", "AZ", "GE"])).toEqual(["AZ", "GE"]);
    expect(normalizeCountries(["AZ", "XX", "US"])).toEqual(["AZ"]);
    expect(normalizeCountries(["TR", "AM", "GE", "AZ"])).toEqual(["TR", "AM", "GE", "AZ"]);
    expect(normalizeCountries([])).toEqual([]);
    expect(normalizeCountries(null)).toEqual([]);
    expect(normalizeCountries("AZ")).toEqual([]);
  });

  it("nightsFromDateSpan: legacy backfill within range, else null", () => {
    expect(nightsFromDateSpan("2026-07-10", "2026-07-13")).toBe(3);
    expect(nightsFromDateSpan("2026-07-10", "2026-07-11")).toBe(1);
    expect(nightsFromDateSpan("2026-07-10", "2026-07-10")).toBeNull(); // 0 nights < min
    expect(nightsFromDateSpan("2026-07-10", "2026-09-20")).toBeNull(); // > 30 nights
    expect(nightsFromDateSpan("2026-07-10", null)).toBeNull();
    expect(nightsFromDateSpan(null, "2026-07-13")).toBeNull();
    expect(nightsFromDateSpan("not-a-date", "2026-07-13")).toBeNull();
  });

  it("draftSummary formats nights (singular/plural) · countries · Halal", () => {
    expect(draftSummary({ nights: 4, countries: ["AZ", "GE"], halal: true })).toBe("4 nights · AZ/GE · Halal");
    expect(draftSummary({ nights: 1, countries: [], halal: false })).toBe("1 night");
    expect(draftSummary({ nights: 2, countries: ["az", "ge"], halal: false })).toBe("2 nights · AZ/GE");
    expect(draftSummary({ nights: 3, countries: null, halal: true })).toBe("3 nights · Halal");
    expect(draftSummary({ nights: null })).toBe("nights TBD");
  });
});
