/**
 * MONEYCURR-02 (PR A) — the untranslated-total model, executed.
 *
 * The behaviour under test is the one that replaces `amount / (fx[currency] ?? 1)`. There is no
 * fallback rate anywhere in this file's expectations, and that absence is asserted directly:
 * an amount that cannot be converted must come back in a bucket, at face value, counted — never
 * as dollars, and never missing.
 */
import { describe, it, expect } from "vitest";
import {
  usdTotal, mergeUsdTotals, rowUSD, rateFor, untranslatedWarning, untranslatedNote,
  spellBuckets, EMPTY_USD_TOTAL, UNKNOWN_CURRENCY_LABEL, USD,
  type FxTable, type MoneyRow, type UsdTotal,
} from "./usdTotals";
import { SUPPLIER_CURRENCIES } from "./currencies";

const FX: FxTable = { USD: 1, EUR: 0.92, AZN: 1.7, GEL: 2.7, TRY: 32, AMD: 387 };
const row = (amount: number, currency: string): MoneyRow => ({ amount, currency });

describe("rateFor", () => {
  it("USD is 1 by definition — even with no FX table at all", () => {
    expect(rateFor("USD", FX)).toBe(1);
    expect(rateFor("USD", {})).toBe(1);
    expect(rateFor("usd", null)).toBe(1);
    expect(rateFor(" USD ", undefined)).toBe(1);
    expect(USD).toBe("USD");
  });

  it("a supported non-USD currency converts only with a finite positive rate", () => {
    for (const c of SUPPLIER_CURRENCIES) expect(rateFor(c, FX), c).toBe(FX[c]);
  });

  it("MISSING rate is untranslatable — never 1", () => {
    expect(rateFor("AZN", { USD: 1 })).toBeNull();
    expect(rateFor("AMD", {})).toBeNull();
    expect(rateFor("GEL", null)).toBeNull();
    expect(rateFor("GEL", undefined)).toBeNull();
  });

  it("zero, negative, NaN and infinite rates are not rates", () => {
    for (const bad of [0, -1, -0.5, NaN, Infinity, -Infinity]) {
      expect(rateFor("AZN", { USD: 1, AZN: bad }), String(bad)).toBeNull();
    }
  });

  it("a non-numeric rate is not a rate", () => {
    expect(rateFor("AZN", { AZN: "1.7" } as unknown as FxTable)).toBeNull();
  });

  it("an unknown currency is untranslatable however good the table is", () => {
    expect(rateFor("ZZZ", FX)).toBeNull();
    expect(rateFor("TESTER M02", FX)).toBeNull();
    expect(rateFor("", FX)).toBeNull();
    expect(rateFor(null, FX)).toBeNull();
  });

  it("lowercase and padded codes still find their rate", () => {
    expect(rateFor(" azn ", FX)).toBe(1.7);
    expect(rateFor("eur", FX)).toBe(0.92);
  });
});

describe("rowUSD", () => {
  it("converts a valid non-USD amount", () => {
    expect(rowUSD(row(170, "AZN"), FX)).toBe(100);
    expect(rowUSD(row(270, "GEL"), FX)).toBe(100);
    expect(rowUSD(row(387, "AMD"), FX)).toBe(1);
    expect(rowUSD(row(320, "TRY"), FX)).toBe(10);
  });

  it("passes USD straight through", () => {
    expect(rowUSD(row(100, "USD"), FX)).toBe(100);
    expect(rowUSD(row(100, "usd"), {})).toBe(100);
  });

  it("answers null — NOT the face value — when it cannot convert", () => {
    expect(rowUSD(row(50, "ZZZ"), FX)).toBeNull();
    expect(rowUSD(row(50, "AZN"), { USD: 1 })).toBeNull();
    expect(rowUSD(row(50, "AZN"), { USD: 1, AZN: 0 })).toBeNull();
  });

  it("a non-numeric amount is zero dollars, not NaN", () => {
    expect(rowUSD({ amount: "x" as unknown as number, currency: "USD" }, FX)).toBe(0);
  });
});

describe("usdTotal — the shape of the answer", () => {
  it("empty input is COMPLETE, zero dollars, no buckets", () => {
    for (const input of [[], null, undefined]) {
      const t = usdTotal(input, FX);
      expect(t).toEqual({ usd: 0, translatedRows: 0, buckets: [], untranslatedRows: 0, complete: true });
    }
    expect(EMPTY_USD_TOTAL.complete).toBe(true);
    expect(EMPTY_USD_TOTAL.usd).toBe(0);
    expect(EMPTY_USD_TOTAL.buckets).toEqual([]);
  });

  it("all-translatable rows give a complete total and no buckets", () => {
    const t = usdTotal([row(100, "USD"), row(170, "AZN"), row(270, "GEL")], FX);
    expect(t.usd).toBe(300);
    expect(t.translatedRows).toBe(3);
    expect(t.untranslatedRows).toBe(0);
    expect(t.buckets).toEqual([]);
    expect(t.complete).toBe(true);
  });

  it("ONE unknown currency becomes one bucket, at face value, and is counted", () => {
    const t = usdTotal([row(100, "USD"), row(30, "ZZZ")], FX);
    expect(t.usd, "the unknown amount is NOT in the dollars").toBe(100);
    expect(t.buckets).toEqual([{ currency: "ZZZ", amount: 30, rows: 1 }]);
    expect(t.untranslatedRows).toBe(1);
    expect(t.translatedRows).toBe(1);
    expect(t.complete).toBe(false);
  });

  it("NO FALLBACK: the same rows would have totalled 130 under the old `?? 1` rule", () => {
    const rows = [row(100, "USD"), row(30, "ZZZ")];
    const old = rows.reduce((s, r) => s + r.amount / (FX[r.currency] ?? 1), 0);
    expect(old, "what the defect produced").toBe(130);
    expect(usdTotal(rows, FX).usd, "what it produces now").toBe(100);
  });

  it("MULTIPLE unknown currencies become separate buckets", () => {
    const t = usdTotal([row(30, "ZZZ"), row(80, "ABC"), row(100, "USD")], FX);
    expect(t.buckets).toEqual([
      { currency: "ABC", amount: 80, rows: 1 },
      { currency: "ZZZ", amount: 30, rows: 1 },
    ]);
    expect(t.untranslatedRows).toBe(2);
    expect(t.usd).toBe(100);
  });

  it("repeated rows in one currency AGGREGATE into a single bucket", () => {
    const t = usdTotal([row(30, "ZZZ"), row(20, "ZZZ"), row(1.5, "zzz")], FX);
    expect(t.buckets).toEqual([{ currency: "ZZZ", amount: 51.5, rows: 3 }]);
    expect(t.untranslatedRows).toBe(3);
  });

  it("a SUPPORTED currency with no rate is untranslatable too — and keeps its own code", () => {
    const t = usdTotal([row(100, "USD"), row(1700, "AZN")], { USD: 1 });
    expect(t.usd).toBe(100);
    expect(t.buckets).toEqual([{ currency: "AZN", amount: 1700, rows: 1 }]);
    expect(t.complete).toBe(false);
  });

  it("mixed translated and untranslated rows: both sides survive", () => {
    const t = usdTotal([row(170, "AZN"), row(30, "ZZZ"), row(100, "USD"), row(80, "ABC"), row(270, "GEL")], FX);
    expect(t.usd).toBe(300);
    expect(t.translatedRows).toBe(3);
    expect(t.untranslatedRows).toBe(2);
    expect(t.buckets.map((b) => b.currency)).toEqual(["ABC", "ZZZ"]);
    expect(t.complete).toBe(false);
  });

  it("NOTHING IS DROPPED: translated + untranslated always equals the input length", () => {
    const rows = [row(1, "USD"), row(2, "ZZZ"), row(3, "AZN"), row(4, ""), row(5, "AMD"), row(6, "QQQ")];
    for (const fx of [FX, { USD: 1 }, {}, null]) {
      const t = usdTotal(rows, fx);
      expect(t.translatedRows + t.untranslatedRows, JSON.stringify(fx)).toBe(rows.length);
      const inBuckets = t.buckets.reduce((s, b) => s + b.rows, 0);
      expect(inBuckets).toBe(t.untranslatedRows);
    }
  });

  it("a blank currency gets an authored bucket label, never an empty one", () => {
    const t = usdTotal([row(12, ""), row(8, "   ")], FX);
    expect(t.buckets).toEqual([{ currency: UNKNOWN_CURRENCY_LABEL, amount: 20, rows: 2 }]);
    expect(UNKNOWN_CURRENCY_LABEL).not.toMatch(/null|undefined/);
  });

  it("zero/negative/NaN/infinite rates push the row into its bucket", () => {
    for (const bad of [0, -1, NaN, Infinity]) {
      const t = usdTotal([row(100, "AZN")], { USD: 1, AZN: bad });
      expect(t.usd, String(bad)).toBe(0);
      expect(t.buckets, String(bad)).toEqual([{ currency: "AZN", amount: 100, rows: 1 }]);
    }
  });
});

describe("determinism, rounding, immutability", () => {
  it("bucket order is currency A→Z whatever order the rows arrive in", () => {
    const rows = [row(1, "ZZZ"), row(2, "ABC"), row(3, "MMM"), row(4, "ABC")];
    const expected = ["ABC", "MMM", "ZZZ"];
    const perms = [rows, [...rows].reverse(), [rows[2], rows[0], rows[3], rows[1]]];
    for (const p of perms) expect(usdTotal(p, FX).buckets.map((b) => b.currency)).toEqual(expected);
  });

  it("the same input twice gives an identical answer", () => {
    const rows = [row(30, "ZZZ"), row(170, "AZN"), row(80, "ABC")];
    expect(usdTotal(rows, FX)).toEqual(usdTotal(rows, FX));
  });

  it("money rounds to 2 decimals on KARVEN's basis", () => {
    expect(usdTotal([row(10, "AZN")], { USD: 1, AZN: 3 }).usd).toBe(3.33);
    expect(usdTotal([row(0.1, "USD"), row(0.2, "USD")], FX).usd).toBe(0.3);
    expect(rowUSD(row(1, "AZN"), { AZN: 3 })).toBe(0.33);
    expect(usdTotal([row(1.005, "ZZZ"), row(1.005, "ZZZ")], FX).buckets[0].amount).toBe(2.01);
  });

  it("neither the rows nor the FX table are mutated — not their values, and not their ORDER", () => {
    // Amounts DESCENDING on purpose. An earlier version of this test used ascending amounts, so
    // an in-place `rows.sort()` inside the model changed nothing observable and the mutation
    // gate caught the test, not the code. Order is part of what "not mutated" means.
    const a = row(900, "ZZZ"), b = row(170, "AZN"), c = row(5, "USD");
    const rows = [a, b, c];
    const rowsBefore = JSON.stringify(rows);
    const fx = { ...FX };
    const fxBefore = JSON.stringify(fx);

    usdTotal(rows, fx);
    mergeUsdTotals(usdTotal(rows, fx), usdTotal(rows, fx));

    expect(JSON.stringify(rows)).toBe(rowsBefore);
    expect(JSON.stringify(fx)).toBe(fxBefore);
    expect(rows, "the same objects, in the same order").toEqual([a, b, c]);
    expect(rows[0]).toBe(a);
    expect(rows[1]).toBe(b);
    expect(rows[2]).toBe(c);
    expect(rows.map((r) => r.amount)).toEqual([900, 170, 5]);
  });

  it("a readonly input is accepted and never written through", () => {
    const frozen = Object.freeze([Object.freeze(row(900, "ZZZ")), Object.freeze(row(5, "USD"))]);
    expect(() => usdTotal(frozen, Object.freeze({ ...FX }))).not.toThrow();
    expect(frozen.map((r) => r.amount)).toEqual([900, 5]);
  });

  it("EMPTY_USD_TOTAL cannot be mutated by a caller — object AND its bucket list", () => {
    expect(Object.isFrozen(EMPTY_USD_TOTAL)).toBe(true);
    expect(Object.isFrozen(EMPTY_USD_TOTAL.buckets), "a shared array a caller could push to").toBe(true);
  });
});

describe("mergeUsdTotals", () => {
  it("adds dollars, merges buckets of the same currency, keeps the ordering", () => {
    const a = usdTotal([row(100, "USD"), row(30, "ZZZ")], FX);
    const b = usdTotal([row(170, "AZN"), row(20, "ZZZ"), row(80, "ABC")], FX);
    const m = mergeUsdTotals(a, b);
    expect(m.usd).toBe(200);
    expect(m.translatedRows).toBe(2);
    expect(m.untranslatedRows).toBe(3);
    expect(m.buckets).toEqual([
      { currency: "ABC", amount: 80, rows: 1 },
      { currency: "ZZZ", amount: 50, rows: 2 },
    ]);
    expect(m.complete).toBe(false);
  });

  it("merging complete totals stays complete", () => {
    const m = mergeUsdTotals(usdTotal([row(1, "USD")], FX), usdTotal([row(170, "AZN")], FX));
    expect(m.complete).toBe(true);
    expect(m.usd).toBe(101);
  });

  it("merging nothing is the empty total", () => {
    expect(mergeUsdTotals()).toEqual({ usd: 0, translatedRows: 0, buckets: [], untranslatedRows: 0, complete: true });
  });
});

describe("the authored warning (defined here, wired to no screen in PR A)", () => {
  const partial = (rows: MoneyRow[]): UsdTotal => usdTotal(rows, FX);

  it("a complete total has no warning at all", () => {
    expect(untranslatedWarning(usdTotal([row(100, "USD")], FX))).toBeNull();
    expect(untranslatedNote(usdTotal([row(100, "USD")], FX))).toBe("");
  });

  it("ONE row, ONE currency reads in the singular", () => {
    const w = untranslatedWarning(partial([row(30, "ZZZ")]))!;
    expect(w).toContain("1 amount is not included in the USD total");
    expect(w).toContain("ZZZ 30.00");
    expect(w).toContain("that currency");
    expect(w).toContain("it has");
    expect(w).not.toContain("those currencies");
  });

  it("MANY rows and MANY currencies read in the plural, and name every bucket", () => {
    const w = untranslatedWarning(partial([row(30, "ZZZ"), row(80, "ABC"), row(5, "ABC")]))!;
    expect(w).toContain("3 amounts are not included in the USD total");
    expect(w).toContain("ABC 85.00");
    expect(w).toContain("ZZZ 30.00");
    expect(w).toContain("those currencies");
    expect(w).toContain("they have");
  });

  it("it says WHY, and never blames the operator or leaks technical text", () => {
    const w = untranslatedWarning(partial([row(30, "ZZZ")]))!;
    expect(w).toMatch(/no exchange rate on file/i);
    expect(w).toMatch(/face value/i);
    expect(w).not.toMatch(/null|undefined|NaN|fx\[|error|invalid/i);
  });

  it("the warning EXISTS whenever the total is incomplete — it cannot hide the gap", () => {
    for (const rows of [[row(30, "ZZZ")], [row(30, "ZZZ"), row(100, "USD")], [row(1, ""), row(2, "QQQ")]]) {
      const t = partial(rows);
      expect(t.complete).toBe(false);
      expect(untranslatedWarning(t)).not.toBeNull();
      expect(untranslatedNote(t)).not.toBe("");
    }
  });

  it("spellBuckets prints face value with two decimals, in bucket order", () => {
    expect(spellBuckets(partial([row(30, "ZZZ"), row(80, "ABC")]).buckets)).toBe("ABC 80.00, ZZZ 30.00");
    expect(spellBuckets([])).toBe("");
  });
});
