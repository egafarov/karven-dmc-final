import { describe, it, expect } from "vitest";
import { SALE_CURRENCIES, SUPPLIER_CURRENCIES, currencyOptions } from "./currencies";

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
});
