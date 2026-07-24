import { describe, it, expect } from "vitest";
import { SALE_CURRENCIES, SUPPLIER_CURRENCIES, currencyOptions, currencyValue } from "./currencies";

describe("currency lists", () => {
  it("sale currencies are USD/EUR only (current KARVEN business rule)", () => {
    expect([...SALE_CURRENCIES]).toEqual(["USD", "EUR"]);
  });
  it("supplier currencies add the local operating currencies", () => {
    expect([...SUPPLIER_CURRENCIES]).toEqual(["USD", "EUR", "AZN", "GEL", "TRY"]);
  });
});

describe("currencyOptions", () => {
  it("returns the standard supplier list for a known or blank value", () => {
    expect(currencyOptions("USD")).toEqual(["USD", "EUR", "AZN", "GEL", "TRY"]);
    expect(currencyOptions(null)).toEqual(["USD", "EUR", "AZN", "GEL", "TRY"]);
    expect(currencyOptions("")).toEqual(["USD", "EUR", "AZN", "GEL", "TRY"]);
  });
  it("keeps an unknown legacy value selectable (never silently dropped) and lists it first", () => {
    expect(currencyOptions("RUB")).toEqual(["RUB", "USD", "EUR", "AZN", "GEL", "TRY"]);
    expect(currencyOptions("rub")).toEqual(["RUB", "USD", "EUR", "AZN", "GEL", "TRY"]);
  });
  it("treats a lowercase / mixed-case known code as known — no duplicate option", () => {
    expect(currencyOptions("eur")).toEqual(["USD", "EUR", "AZN", "GEL", "TRY"]);
    expect(currencyOptions("Usd")).toEqual(["USD", "EUR", "AZN", "GEL", "TRY"]);
  });
  it("trims surrounding whitespace before matching (legacy free-text values)", () => {
    expect(currencyOptions(" usd ")).toEqual(["USD", "EUR", "AZN", "GEL", "TRY"]);
    expect(currencyOptions(" gbp ")).toEqual(["GBP", "USD", "EUR", "AZN", "GEL", "TRY"]);
  });
});

describe("currencyValue (the <select> value)", () => {
  it("trims + uppercases so a whitespace / lowercase legacy value still matches an option", () => {
    expect(currencyValue(" USD")).toBe("USD");
    expect(currencyValue(" eur ")).toBe("EUR");
    expect(currencyValue("azn")).toBe("AZN");
    expect(currencyValue(" gbp ")).toBe("GBP");
  });
  it("falls back to USD for blank / null / undefined", () => {
    expect(currencyValue("")).toBe("USD");
    expect(currencyValue("   ")).toBe("USD");
    expect(currencyValue(null)).toBe("USD");
    expect(currencyValue(undefined)).toBe("USD");
  });
  it("INVARIANT: currencyValue(x) is always one of currencyOptions(x) — the <select> value never mismatches its options", () => {
    for (const x of [" USD", " eur ", "azn", " gbp ", "RUB", "", "   ", null, undefined, "Gel", "try "]) {
      expect(currencyOptions(x)).toContain(currencyValue(x));
    }
  });
});
