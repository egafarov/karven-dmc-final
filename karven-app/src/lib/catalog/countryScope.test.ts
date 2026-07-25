import { describe, it, expect } from "vitest";
import {
  normalizeCatalogCountryCode,
  resolveCatalogCountryCode,
  catalogCountryLabel,
  sortByCountryRelevance,
  isCrossCountry,
  presentCountries,
} from "./countryScope";

describe("S2 catalog country scoping — code validation & resolution", () => {
  it("normalizes a valid alpha-2 (upper/trim), rejects unknown", () => {
    expect(normalizeCatalogCountryCode("az")).toBe("AZ");
    expect(normalizeCatalogCountryCode(" ge ")).toBe("GE");
    expect(normalizeCatalogCountryCode("ZZ")).toBeNull();
    expect(normalizeCatalogCountryCode("")).toBeNull();
    expect(normalizeCatalogCountryCode(null)).toBeNull();
    expect(normalizeCatalogCountryCode(undefined)).toBeNull();
  });

  it("resolves legacy free-text exactly like the 0077/0069 backfill", () => {
    expect(resolveCatalogCountryCode("Azerbaijan")).toBe("AZ");
    expect(resolveCatalogCountryCode("Georgia")).toBe("GE");
    expect(resolveCatalogCountryCode("AZ")).toBe("AZ"); // codes resolve too
    expect(resolveCatalogCountryCode("Türkiye")).toBe("TR"); // transliteration path
    expect(resolveCatalogCountryCode("Neverland")).toBeNull(); // never guessed
    expect(resolveCatalogCountryCode("")).toBeNull();
    expect(resolveCatalogCountryCode(null)).toBeNull();
  });

  it("labels a stored code and blanks an unset one", () => {
    expect(catalogCountryLabel("AZ")).toBe("Azerbaijan");
    expect(catalogCountryLabel(null)).toBe("");
  });
});

describe("S2 catalog country scoping — SOFT relevance sort (never hides)", () => {
  const rows = [
    { id: "a", country_code: "GE" },
    { id: "b", country_code: "AZ" },
    { id: "c", country_code: null },
    { id: "d", country_code: "AZ" },
    { id: "e", country_code: "TR" },
  ];

  it("floats same-country rows first, preserving relative order (stable)", () => {
    const out = sortByCountryRelevance(rows, "AZ");
    expect(out.map((r) => r.id)).toEqual(["b", "d", "a", "c", "e"]);
  });

  it("NEVER drops a row — every input survives, cross-country included", () => {
    const out = sortByCountryRelevance(rows, "AZ");
    expect(out).toHaveLength(rows.length);
    expect(new Set(out.map((r) => r.id))).toEqual(new Set(["a", "b", "c", "d", "e"]));
  });

  it("leaves order untouched for null/invalid active country", () => {
    expect(sortByCountryRelevance(rows, null).map((r) => r.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(sortByCountryRelevance(rows, "ZZ").map((r) => r.id)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("does not mutate the input array", () => {
    const copy = rows.slice();
    sortByCountryRelevance(rows, "AZ");
    expect(rows).toEqual(copy);
  });
});

describe("S2 catalog country scoping — cross-country hint & present set", () => {
  it("flags cross-country only when both sides are known and differ", () => {
    expect(isCrossCountry({ country_code: "GE" }, "AZ")).toBe(true);
    expect(isCrossCountry({ country_code: "AZ" }, "AZ")).toBe(false);
    expect(isCrossCountry({ country_code: null }, "AZ")).toBe(false);
    expect(isCrossCountry({ country_code: "GE" }, null)).toBe(false);
  });

  it("lists distinct present countries by name", () => {
    const out = presentCountries([
      { country_code: "GE" },
      { country_code: "AZ" },
      { country_code: "AZ" },
      { country_code: null },
      { country_code: "zz" }, // invalid dropped from the filter list
    ]);
    expect(out).toEqual([
      { code: "AZ", name: "Azerbaijan" },
      { code: "GE", name: "Georgia" },
    ]);
  });
});
