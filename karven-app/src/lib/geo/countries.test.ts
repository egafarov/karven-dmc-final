import { describe, it, expect } from "vitest";
import { COUNTRIES, getCountry, isValidCountryCode, countryName, resolveCountry, searchCountries } from "./countries";
import { geoNormalize } from "./normalize";

describe("geoNormalize", () => {
  it("uppercases and strips separators/punctuation", () => {
    expect(geoNormalize(" Hong-Kong! ")).toBe("HONGKONG");
    expect(geoNormalize("50/50 terms")).toBe("5050TERMS");
  });
  it("strips diacritics like the seed generator", () => {
    expect(geoNormalize("Åland")).toBe("ALAND");
    expect(geoNormalize("Türkiye")).toBe("TURKIYE");
  });
  it("null/undefined/empty → empty string", () => {
    expect(geoNormalize(null)).toBe("");
    expect(geoNormalize(undefined)).toBe("");
    expect(geoNormalize("  ")).toBe("");
  });
});

describe("country reference integrity (generated seed mirror)", () => {
  it("full ISO 3166-1 set with unique codes and names", () => {
    expect(COUNTRIES.length).toBe(250);
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(250);
    expect(new Set(COUNTRIES.map((c) => c.code3)).size).toBe(250);
    expect(new Set(COUNTRIES.map((c) => c.name)).size).toBe(250);
  });
  it("aliases are globally unique (deterministic backfill guarantee)", () => {
    const seen = new Map<string, string>();
    for (const c of COUNTRIES) for (const a of c.aliases) {
      expect(seen.has(a) && seen.get(a) !== c.code, `alias ${a} owned by ${seen.get(a)} and ${c.code}`).toBe(false);
      seen.set(a, c.code);
    }
  });
  it("every country lists its own codes and normalized name as aliases", () => {
    for (const c of COUNTRIES) {
      expect(c.aliases).toContain(c.code);
      expect(c.aliases).toContain(c.code3);
      expect(c.aliases).toContain(geoNormalize(c.name));
    }
  });
});

describe("search / resolve (LEG-001 §23 1-5)", () => {
  it("1: search by canonical name", () => {
    expect(searchCountries("Azerbaijan")[0]?.code).toBe("AZ");
    expect(searchCountries("georgia")[0]?.code).toBe("GE");
  });
  it("2: search by alpha-2", () => {
    expect(searchCountries("az")[0]?.code).toBe("AZ");
    expect(searchCountries("tr")[0]?.code).toBe("TR");
  });
  it("3: search by alpha-3", () => {
    expect(searchCountries("AZE")[0]?.code).toBe("AZ");
    expect(searchCountries("geo")[0]?.code).toBe("GE");
  });
  it("4: approved alias resolution (incl. the real staging legacy value)", () => {
    expect(resolveCountry("HONGKONG")?.code).toBe("HK");
    expect(resolveCountry("Hong Kong")?.code).toBe("HK");
    expect(resolveCountry("Türkiye")?.code).toBe("TR");
    expect(resolveCountry("aze")?.code).toBe("AZ");
  });
  it("5: unknown country rejected everywhere", () => {
    expect(resolveCountry("Atlantis")).toBeNull();
    expect(getCountry("XX")).toBeNull();
    expect(isValidCountryCode("XX")).toBe(false);
    expect(isValidCountryCode("")).toBe(false);
    expect(searchCountries("zzzzqqq")).toEqual([]);
  });
  it("prefix beats substring; results deterministic and limited", () => {
    const r = searchCountries("united", 50);
    expect(r.length).toBeGreaterThanOrEqual(4);
    expect(r.map((c) => c.code)).toContain("US");
    expect(r.map((c) => c.code)).toContain("GB");
    expect(searchCountries("united", 3).length).toBe(3);
    expect(searchCountries("")).toEqual([]);
  });
  it("countryName maps stored codes for display", () => {
    expect(countryName("HK")).toBe("Hong Kong");
    expect(countryName("az")).toBe("Azerbaijan");
    expect(countryName(null)).toBe("");
    expect(countryName("ZZ")).toBe("ZZ"); // unknown → raw fallback, never invented
  });
});
