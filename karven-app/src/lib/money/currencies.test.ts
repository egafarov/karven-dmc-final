/**
 * MONEYCURR-02 (PR A) — the role-based currency vocabulary, executed.
 *
 * TWO EARLIER PINS CHANGE HERE, deliberately, and are restated rather than deleted:
 *
 *  1. `SUPPLIER_CURRENCIES` used to be pinned as exactly [USD, EUR, AZN, GEL, TRY]. AMD is now
 *     in it. That is not drift: KARVEN has a live Armenian office keeping books in Armenian
 *     Dram, production already holds an office row in AMD, and the code was named only inside
 *     the offices screen — so the shared list rejected a currency the business genuinely uses
 *     (owner decision, 2026-08-29).
 *  2. `currencyOptions(...)` therefore returns six codes, not five. Its CONTRACT is unchanged
 *     and still pinned below: a stored value is never dropped, never duplicated and never
 *     silently rewritten.
 *
 * Everything else these tests asserted before still holds and is still asserted.
 */
import { describe, it, expect } from "vitest";
import {
  SALE_CURRENCIES, SUPPLIER_CURRENCIES, OFFICE_CURRENCIES,
  CURRENCY_SHAPE, normalizeCurrency, hasCurrencyShape,
  isSaleCurrency, isSupplierCurrency, isOfficeCurrency,
  parseSaleCurrency, parseSupplierCurrency, parseOfficeCurrency,
  saleCurrencyRefusal, supplierCurrencyRefusal, officeCurrencyRefusal,
  SALE_CURRENCY_REFUSAL, SUPPLIER_CURRENCY_REFUSAL, OFFICE_CURRENCY_REFUSAL,
  saleCurrencyOptions, supplierCurrencyOptions, officeCurrencyOptions,
  currencyOptions, currencyValue,
} from "./currencies";

const SIX = ["USD", "EUR", "AZN", "GEL", "TRY", "AMD"];

describe("the three roles are three lists", () => {
  it("sale currencies are USD/EUR only — the invoice engine is single-currency", () => {
    expect([...SALE_CURRENCIES]).toEqual(["USD", "EUR"]);
  });

  it("supplier currencies are the six KARVEN buys in, AMD included", () => {
    expect([...SUPPLIER_CURRENCIES]).toEqual(SIX);
  });

  it("office currencies are the six an office may keep books in, AMD included", () => {
    expect([...OFFICE_CURRENCIES]).toEqual(SIX);
  });

  it("AMD is supported — there is a live Armenian office", () => {
    expect([...SUPPLIER_CURRENCIES]).toContain("AMD");
    expect([...OFFICE_CURRENCIES]).toContain("AMD");
    expect(isSupplierCurrency("AMD")).toBe(true);
    expect(isOfficeCurrency("AMD")).toBe(true);
  });

  it("TRY is supported — the omission from the old cost list was drift, not a decision", () => {
    expect([...SUPPLIER_CURRENCIES]).toContain("TRY");
    expect([...OFFICE_CURRENCIES]).toContain("TRY");
    expect(isSupplierCurrency("TRY")).toBe(true);
  });

  it("ROLE SEPARATION: a supplier currency is not thereby a sale currency", () => {
    for (const c of ["AZN", "GEL", "TRY", "AMD"]) {
      expect(isSupplierCurrency(c), c).toBe(true);
      expect(isSaleCurrency(c), `${c} must never pass the sale guard`).toBe(false);
      expect(parseSaleCurrency(c), c).toBeNull();
    }
  });

  it("ROLE SEPARATION: the sale list is a strict subset and must not be widened to the supplier list", () => {
    expect(SALE_CURRENCIES.length).toBeLessThan(SUPPLIER_CURRENCIES.length);
    for (const c of SALE_CURRENCIES) expect([...SUPPLIER_CURRENCIES]).toContain(c);
    expect([...SALE_CURRENCIES]).not.toEqual([...SUPPLIER_CURRENCIES]);
  });

  it("every code in every role is the canonical shape", () => {
    for (const c of [...SALE_CURRENCIES, ...SUPPLIER_CURRENCIES, ...OFFICE_CURRENCIES]) {
      expect(CURRENCY_SHAPE.test(c), c).toBe(true);
    }
  });
});

describe("normalization is explicit, and is not forgiveness", () => {
  it("trims and uppercases", () => {
    expect(normalizeCurrency(" eur ")).toBe("EUR");
    expect(normalizeCurrency("azn")).toBe("AZN");
    expect(normalizeCurrency("\tUsd\n")).toBe("USD");
  });

  it("null / undefined / blank normalise to the empty string, never to USD", () => {
    for (const v of [null, undefined, "", "   "]) expect(normalizeCurrency(v)).toBe("");
  });

  it("a supported code survives lowercase and padding on every role", () => {
    expect(isSaleCurrency(" eur ")).toBe(true);
    expect(isSupplierCurrency(" amd ")).toBe(true);
    expect(isOfficeCurrency("try")).toBe(true);
  });

  it("normalising an unsupported code does NOT make it supported", () => {
    expect(normalizeCurrency("zzz")).toBe("ZZZ");
    expect(isSupplierCurrency("zzz")).toBe(false);
    expect(isSupplierCurrency("ZZZ")).toBe(false);
  });

  it("shape and support are two questions", () => {
    expect(hasCurrencyShape("ZZZ")).toBe(true);            // right shape …
    expect(isSupplierCurrency("ZZZ")).toBe(false);         // … still not supported
    expect(hasCurrencyShape("TESTER M02")).toBe(false);
    expect(hasCurrencyShape("US")).toBe(false);
    expect(hasCurrencyShape("USDD")).toBe(false);
    expect(hasCurrencyShape("")).toBe(false);
  });
});

describe("guards refuse, and never substitute", () => {
  it("an unsupported but syntactically valid code is refused by every role", () => {
    for (const c of ["ZZZ", "GBP", "RUB", "JPY"]) {
      expect(isSaleCurrency(c), c).toBe(false);
      expect(isSupplierCurrency(c), c).toBe(false);
      expect(isOfficeCurrency(c), c).toBe(false);
    }
  });

  it("malformed, blank and non-string values are refused by every role", () => {
    for (const v of ["", "   ", "TESTER M02", "US", "USDD", "12", null, undefined, 7, {}, []]) {
      expect(isSaleCurrency(v), JSON.stringify(v)).toBe(false);
      expect(isSupplierCurrency(v), JSON.stringify(v)).toBe(false);
      expect(isOfficeCurrency(v), JSON.stringify(v)).toBe(false);
    }
  });

  it("a parser answers with the code it was GIVEN, or null — never with USD", () => {
    expect(parseSupplierCurrency(" azn ")).toBe("AZN");
    expect(parseOfficeCurrency("amd")).toBe("AMD");
    expect(parseSaleCurrency("eur")).toBe("EUR");
    for (const bad of ["ZZZ", "", "   ", null, undefined, "TESTER M02"]) {
      expect(parseSaleCurrency(bad), JSON.stringify(bad)).toBeNull();
      expect(parseSupplierCurrency(bad), JSON.stringify(bad)).toBeNull();
      expect(parseOfficeCurrency(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("NO USD FALLBACK: nothing unsupported is ever answered as USD", () => {
    for (const bad of ["ZZZ", "GBP", "TESTER M02", "", null, undefined]) {
      expect(parseSaleCurrency(bad)).not.toBe("USD");
      expect(parseSupplierCurrency(bad)).not.toBe("USD");
      expect(parseOfficeCurrency(bad)).not.toBe("USD");
    }
  });
});

describe("refusals are authored, and generated from the role's own list", () => {
  it("each role refuses with its own sentence, and they differ", () => {
    expect(saleCurrencyRefusal("ZZZ")).toBe(SALE_CURRENCY_REFUSAL);
    expect(supplierCurrencyRefusal("ZZZ")).toBe(SUPPLIER_CURRENCY_REFUSAL);
    expect(officeCurrencyRefusal("ZZZ")).toBe(OFFICE_CURRENCY_REFUSAL);
    expect(new Set([SALE_CURRENCY_REFUSAL, SUPPLIER_CURRENCY_REFUSAL, OFFICE_CURRENCY_REFUSAL]).size).toBe(3);
  });

  it("a supported value is not refused", () => {
    expect(saleCurrencyRefusal("eur")).toBeNull();
    expect(supplierCurrencyRefusal(" amd ")).toBeNull();
    expect(officeCurrencyRefusal("TRY")).toBeNull();
  });

  it("each sentence names EVERY code its own list accepts, and none it does not", () => {
    for (const c of SALE_CURRENCIES) expect(SALE_CURRENCY_REFUSAL, c).toContain(c);
    for (const c of SUPPLIER_CURRENCIES) expect(SUPPLIER_CURRENCY_REFUSAL, c).toContain(c);
    for (const c of OFFICE_CURRENCIES) expect(OFFICE_CURRENCY_REFUSAL, c).toContain(c);
    for (const c of ["AZN", "GEL", "TRY", "AMD"]) {
      expect(SALE_CURRENCY_REFUSAL, `the sale refusal must not offer ${c}`).not.toContain(c);
    }
  });

  it("the sentences are product English — no code, no field name, no storage word", () => {
    for (const s of [SALE_CURRENCY_REFUSAL, SUPPLIER_CURRENCY_REFUSAL, OFFICE_CURRENCY_REFUSAL]) {
      expect(s).not.toMatch(/null|undefined|constraint|column|check|regex|PGRST|SQL|migration/i);
      expect(s.endsWith(".")).toBe(true);
      expect(s.length).toBeGreaterThan(40);
    }
  });

  it("the supplier refusal explains the CONSEQUENCE, not just the rule", () => {
    expect(SUPPLIER_CURRENCY_REFUSAL).toMatch(/exchange rate/i);
    expect(SUPPLIER_CURRENCY_REFUSAL).toMatch(/USD totals/i);
  });
});

describe("reading what is already stored (display, not admission)", () => {
  it("each role's picker lists its own codes", () => {
    expect(saleCurrencyOptions("USD")).toEqual(["USD", "EUR"]);
    expect(supplierCurrencyOptions("USD")).toEqual(SIX);
    expect(officeCurrencyOptions(null)).toEqual(SIX);
  });

  it("currencyOptions is the supplier role under its original name (five screens import it)", () => {
    expect(currencyOptions("USD")).toEqual(SIX);
    expect(currencyOptions(null)).toEqual(SIX);
    expect(currencyOptions("")).toEqual(SIX);
  });

  it("an unknown legacy value stays selectable and is listed first — never silently dropped", () => {
    expect(currencyOptions("RUB")).toEqual(["RUB", ...SIX]);
    expect(currencyOptions("rub")).toEqual(["RUB", ...SIX]);
    expect(saleCurrencyOptions("AZN")).toEqual(["AZN", "USD", "EUR"]);
  });

  it("a lowercase / mixed-case known code is known — no duplicate option", () => {
    expect(currencyOptions("eur")).toEqual(SIX);
    expect(currencyOptions("Usd")).toEqual(SIX);
    expect(currencyOptions("amd")).toEqual(SIX);
  });

  it("surrounding whitespace is trimmed before matching (legacy free-text values)", () => {
    expect(currencyOptions(" usd ")).toEqual(SIX);
    expect(currencyOptions(" gbp ")).toEqual(["GBP", ...SIX]);
  });

  it("being listed is not being accepted — an unknown option still fails its guard", () => {
    expect(currencyOptions("RUB")).toContain("RUB");
    expect(isSupplierCurrency("RUB")).toBe(false);
    expect(supplierCurrencyRefusal("RUB")).toBe(SUPPLIER_CURRENCY_REFUSAL);
  });

  it("currencyValue trims + uppercases, and keeps an unsupported code as ITSELF", () => {
    expect(currencyValue(" USD")).toBe("USD");
    expect(currencyValue(" eur ")).toBe("EUR");
    expect(currencyValue("azn")).toBe("AZN");
    expect(currencyValue(" gbp ")).toBe("GBP");
    expect(currencyValue("zzz"), "showing ZZZ as USD would misreport what is saved").toBe("ZZZ");
  });

  it("currencyValue falls back to USD for BLANK only", () => {
    for (const v of ["", "   ", null, undefined]) expect(currencyValue(v)).toBe("USD");
  });

  it("INVARIANT: currencyValue(x) is always one of currencyOptions(x)", () => {
    for (const x of [" USD", " eur ", "azn", " gbp ", "RUB", "", "   ", null, undefined, "Gel", "try ", "amd"]) {
      expect(currencyOptions(x)).toContain(currencyValue(x));
    }
  });

  it("the lists themselves are never mutated by reading them", () => {
    const before = [...SUPPLIER_CURRENCIES];
    currencyOptions("RUB"); saleCurrencyOptions("ZZZ"); officeCurrencyOptions("QQQ");
    expect([...SUPPLIER_CURRENCIES]).toEqual(before);
  });
});
