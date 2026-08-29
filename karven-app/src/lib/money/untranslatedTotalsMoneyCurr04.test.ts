/**
 * MONEYCURR-04 — THE ACTUALS SIDE STOPS COUNTING MONEY IT CANNOT CONVERT.
 *
 * PR A built the vocabulary and the translated/untranslated model and wired it to nothing. This
 * file is the behavioural proof that every operational actuals path now goes through it: a row is
 * translated at a real rate, or it is held out whole, at face value, in its own currency, counted.
 *
 * THE RULE THAT WAS INVERTED, and why inverting it is correct. Two tests used to assert the old
 * behaviour deliberately — `pl.test.ts` ("unknown currency -> as-USD") and `direct.test.ts` (a zero
 * or NaN rate falls back to 1). They were not oversights; they were a written-down rule, which is
 * exactly why the defect survived four audits. The rule said: an amount whose currency has no rate
 * is worth its own digits in dollars. That is never true. `zzz 30.00` is not $30.00, and neither is
 * a legitimate TRY cost line on a booking whose frozen FX table carries no TRY rate — and no
 * snapshot in production carries one. Those pins are restated here, in the same file as the new
 * behaviour, with the reasoning, rather than deleted.
 *
 * Relative imports throughout: the `@/` alias is not resolved under vitest.
 */

import { describe, it, expect } from "vitest";
import { rateFor, rowUSD, usdTotal, untranslatedWarning, UNKNOWN_CURRENCY_LABEL } from "./usdTotals";
import { costLineUSD, sumCostUSD, supplierBalances, apByOffice, reservationPL } from "../reservation/pl";
import { guideBalances } from "../reservation/guidecash";
import { optionalsTotals, type OptionalTour } from "../reservation/optionals";
import { lineRecon, reconcileBySupplier, reconTotals } from "../reservation/costsheet";
import { costPP, optionalPL, CATALOG_FX } from "../optional/catalog";
import { serviceLinesRevenueUSD } from "../reservation/direct";
import { serializeReportCsv, serializeByOfficeCsv, serializeReportGroupCsv } from "../reports/exportCsv";

/** The rate table production actually carries on every reservation snapshot. Note what is NOT in
 *  it: TRY. A Turkish Lira cost line has no rate anywhere in the live data. */
const PROD_FX = { AMD: 360, AZN: 1.7, EUR: 0.87, GEL: 2.7, USD: 1 };
/** A fuller table, for the cases where a rate does exist. */
const FX = { USD: 1, EUR: 0.92, AZN: 1.7, GEL: 2.7, TRY: 32, AMD: 387 };

const row = (amount: number, currency: string) => ({ amount, currency });

/* ── 1–8: what translates, and what refuses ─────────────────────────────────────────────────── */

describe("MONEYCURR-04 §1 — the translation rule itself", () => {
  it("1. USD is 1 BY DEFINITION, not by lookup — it converts with no FX table at all", () => {
    expect(rateFor("USD", {})).toBe(1);
    expect(rateFor("USD", null)).toBe(1);
    expect(rowUSD(row(30, "USD"), {})).toBe(30);
    expect(sumCostUSD([row(30, "USD")], {} as Record<string, number>).complete).toBe(true);
  });

  it("2. every supported currency converts at its own rate when the table carries one", () => {
    expect(rowUSD(row(92, "EUR"), FX)).toBe(100);
    expect(rowUSD(row(170, "AZN"), FX)).toBe(100);
    expect(rowUSD(row(270, "GEL"), FX)).toBe(100);
    expect(rowUSD(row(3200, "TRY"), FX)).toBe(100);
    expect(rowUSD(row(38700, "AMD"), FX)).toBe(100);
  });

  it("3. an unknown three-letter code is not translated — and is NOT worth its digits in dollars", () => {
    expect(rowUSD(row(30, "ZZZ"), FX)).toBeNull();
    expect(rowUSD(row(30, "XYZ"), PROD_FX)).toBeNull();
  });

  it("4. a lowercase malformed code is normalised for the LOOKUP and still refuses", () => {
    // `zzz` is the exact spelling of the live test row. Case is not what makes it unconvertible;
    // the absence of a rate is. Normalising first means `azn` would convert — a stored-value
    // tolerance PR C will tighten at the input, not something to punish in a total.
    expect(rowUSD(row(30, "zzz"), FX)).toBeNull();
    expect(rowUSD(row(170, "azn"), FX)).toBe(100);
    expect(usdTotal([row(30, "zzz")], FX).buckets[0].currency).toBe("ZZZ");
  });

  it("5. a long malformed code refuses and keeps its own spelling in the bucket", () => {
    const t = usdTotal([row(10, "TESTER M02")], PROD_FX);
    expect(t.usd).toBe(0);
    expect(t.buckets).toEqual([{ currency: "TESTER M02", amount: 10, rows: 1 }]);
  });

  it("6. a blank currency is bucketed under authored words, never under an empty label", () => {
    for (const blank of ["", "   ", null, undefined]) {
      const t = usdTotal([{ amount: 5, currency: blank as unknown as string }], FX);
      expect(t.complete).toBe(false);
      expect(t.buckets[0].currency).toBe(UNKNOWN_CURRENCY_LABEL);
    }
  });

  it("7. a MISSING rate refuses — this is the TRY case, and it is live", () => {
    // Production's configured FX table has no TRY. Before this slice, the first Turkish Lira cost
    // line would have been counted at face value as dollars by every total in the app.
    expect(rateFor("TRY", PROD_FX)).toBeNull();
    expect(rowUSD(row(1200, "TRY"), PROD_FX)).toBeNull();
  });

  it("8. zero, negative, NaN and infinite rates refuse — none of them may divide", () => {
    for (const bad of [0, -1, -0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(rateFor("AZN", { USD: 1, AZN: bad }), String(bad)).toBeNull();
      expect(rowUSD(row(170, "AZN"), { USD: 1, AZN: bad }), String(bad)).toBeNull();
    }
  });
});

/* ── 9–11: how gaps are reported ────────────────────────────────────────────────────────────── */

describe("MONEYCURR-04 §2 — mixed rows, several buckets, repeated currencies", () => {
  it("9. a translated row still counts when a sibling cannot be translated", () => {
    const t = usdTotal([row(100, "USD"), row(170, "AZN"), row(30, "ZZZ")], FX);
    expect(t.usd).toBe(200);          // 100 + 100 — the ZZZ row is NOT in it
    expect(t.translatedRows).toBe(2);
    expect(t.untranslatedRows).toBe(1);
    expect(t.complete).toBe(false);
  });

  it("10. several unconvertible currencies make several buckets, in a deterministic order", () => {
    const t = usdTotal([row(30, "ZZZ"), row(120, "TRY"), row(7, "ABC")], PROD_FX);
    expect(t.buckets.map((b) => b.currency)).toEqual(["ABC", "TRY", "ZZZ"]); // alphabetical, always
    expect(t.usd).toBe(0);
  });

  it("11. two rows in the SAME unconvertible currency make ONE bucket that counts both", () => {
    const t = usdTotal([row(30, "ZZZ"), row(50, "zzz")], FX);
    expect(t.buckets).toEqual([{ currency: "ZZZ", amount: 80, rows: 2 }]);
    expect(t.untranslatedRows).toBe(2);
  });

  it("the warning says how many, in what currency, and WHY — and nothing when nothing is missing", () => {
    expect(untranslatedWarning(usdTotal([row(100, "USD")], FX))).toBeNull();
    const w = untranslatedWarning(usdTotal([row(30, "ZZZ"), row(120, "TRY")], PROD_FX)) as string;
    expect(w).toContain("2 amounts are not included in the USD total");
    expect(w).toContain("TRY 120.00");
    expect(w).toContain("ZZZ 30.00");
    expect(w).toContain("no exchange rate on file");
    expect(w).toContain("face value");
    // Plural-correct: an operator who reads "1 amounts" stops trusting the rest of the screen.
    expect(untranslatedWarning(usdTotal([row(30, "ZZZ")], FX)) as string).toContain("1 amount is");
  });
});

/* ── 12–13: where the rate comes from ───────────────────────────────────────────────────────── */

describe("MONEYCURR-04 §3 — direct reservations and frozen snapshots", () => {
  it("12. a direct reservation with NO usable FX shows no revenue — it does not assume 1", () => {
    const lines = [{ sell_qty: 1, sell_unit_price: 100, status: "active" }];
    expect(serviceLinesRevenueUSD(lines, "EUR", { USD: 1 })).toBeNull();
    expect(serviceLinesRevenueUSD(lines, "TRY", PROD_FX)).toBeNull();
    expect(serviceLinesRevenueUSD(lines, "zzz", PROD_FX)).toBeNull();
  });

  it("12b. RESTATED PIN — direct.test.ts used to assert a 0/NaN rate falls back to 1", () => {
    // The old assertion was `…, { USD: 1, EUR: 0 })).toBe(100)`: a EUR sale reported as $100
    // because its rate was unusable. It was documented as a tolerance ("no Infinity revenue"), and
    // avoiding Infinity was right — but 100 is not the safe answer, it is a different wrong one.
    // No number at all is the safe answer, and REVTIER02 already taught every consumer to read it.
    const lines = [{ sell_qty: 1, sell_unit_price: 100, status: "active" }];
    expect(serviceLinesRevenueUSD(lines, "EUR", { USD: 1, EUR: 0 })).toBeNull();
    expect(serviceLinesRevenueUSD(lines, "EUR", { USD: 1, EUR: Number.NaN })).toBeNull();
    expect(serviceLinesRevenueUSD(lines, "EUR", { USD: 1, EUR: 0.5 })).toBe(200);
  });

  it("13. a reservation carrying the production frozen FX converts every currency it names", () => {
    const t = sumCostUSD([row(170, "AZN"), row(270, "GEL"), row(87, "EUR"), row(3600, "AMD"), row(50, "USD")], PROD_FX);
    expect(t.usd).toBe(360);
    expect(t.complete).toBe(true);
    expect(t.buckets).toEqual([]);
  });
});

/* ── 14–21: each operational surface ────────────────────────────────────────────────────────── */

describe("MONEYCURR-04 §4 — the surfaces", () => {
  it("14. a cost line answers null rather than a number, saved or still a draft", () => {
    // The screen renders both cells through the same helper, so a draft cannot promise a dollar
    // figure that disappears the moment it is saved.
    expect(costLineUSD(row(30, "zzz"), PROD_FX)).toBeNull();
    expect(costLineUSD(row(170, "AZN"), PROD_FX)).toBe(100);
  });

  it("15. an untranslatable COMMISSION is excluded from the commission total and bucketed", () => {
    const t = sumCostUSD([row(170, "AZN"), row(26, "USD"), row(40, "ZZZ")], PROD_FX);
    expect(t.usd).toBe(126);
    expect(t.buckets).toEqual([{ currency: "ZZZ", amount: 40, rows: 1 }]);
  });

  it("16. supplier balances count only translated money and carry their own buckets", () => {
    const costs = [
      { supplier_id: "s1", amount: 170, currency: "AZN" },
      { supplier_id: "s1", amount: 30, currency: "ZZZ" },
    ];
    const pays = [{ supplier_id: "s1", amount: 40, currency: "USD" }];
    const [b] = supplierBalances(costs, pays, PROD_FX);
    expect(b.cost).toBe(100);           // the ZZZ 30 is NOT $30 of supplier cost
    expect(b.paid).toBe(40);
    expect(b.balance).toBe(60);
    expect(b.buckets).toEqual([{ currency: "ZZZ", amount: 30, rows: 1 }]);
    expect(b.complete).toBe(false);
  });

  it("17. one supplier's untranslatable money NEVER appears under another supplier", () => {
    const costs = [
      { supplier_id: "s1", amount: 30, currency: "ZZZ" },
      { supplier_id: "s2", amount: 170, currency: "AZN" },
    ];
    const bs = supplierBalances(costs, [], PROD_FX);
    const s1 = bs.find((b) => b.key === "s1")!;
    const s2 = bs.find((b) => b.key === "s2")!;
    expect(s1.buckets).toEqual([{ currency: "ZZZ", amount: 30, rows: 1 }]);
    expect(s1.untranslatedRows).toBe(1);
    expect(s1.complete).toBe(false);
    expect(s2.buckets).toEqual([]);
    expect(s2.complete).toBe(true);
    expect(s2.cost).toBe(100);
  });

  it("17b. the same isolation holds for AP by operating office", () => {
    const costs = [
      { office_id: "o1", amount: 30, currency: "ZZZ" },
      { office_id: "o2", amount: 170, currency: "AZN" },
      { office_id: null, amount: 10, currency: "USD" },   // falls back to the lead office
    ];
    const aps = apByOffice(costs, [], PROD_FX, "lead");
    const o1 = aps.find((a) => a.officeId === "o1")!;
    const o2 = aps.find((a) => a.officeId === "o2")!;
    const lead = aps.find((a) => a.officeId === "lead")!;
    expect(o1.complete).toBe(false);
    expect(o2.complete).toBe(true);
    expect(lead.complete).toBe(true);
    // The office that HAS the gap must carry it. Asserting only that the OTHERS are empty is how
    // "buckets: []" for everyone slipped past the first mutation run: isolation held, and the
    // evidence vanished.
    expect(o1.buckets).toEqual([{ currency: "ZZZ", amount: 30, rows: 1 }]);
    expect(o1.untranslatedRows).toBe(1);
    expect(o1.cost).toBe(0);
    expect(o2.buckets).toEqual([]);
    expect(lead.buckets).toEqual([]);
    expect(lead.cost).toBe(10);
  });

  it("18. a guide float excludes what it cannot value — and is NOT reported as settled", () => {
    const list = [
      { guide_name: "Ali", kind: "advance", amount: 170, currency: "AZN" },
      { guide_name: "Ali", kind: "return", amount: 170, currency: "AZN" },
      { guide_name: "Ali", kind: "expense", amount: 80, currency: "zzz" },
    ];
    const [b] = guideBalances(list, PROD_FX);
    expect(b.advancesUSD).toBe(100);
    expect(b.returnsUSD).toBe(100);
    expect(b.expensesUSD).toBe(0);      // the zzz expense is not $80 of spending
    expect(b.heldUSD).toBe(0);
    // heldUSD is 0.00 — which WITHOUT the flag reads as "settled, go home". It is not settled.
    expect(b.complete).toBe(false);
    expect(b.buckets).toEqual([{ currency: "ZZZ", amount: 80, rows: 1 }]);
  });

  it("18b. one guide's gap never lands on another guide", () => {
    const bs = guideBalances([
      { guide_name: "Ali", kind: "advance", amount: 80, currency: "zzz" },
      { guide_name: "Nino", kind: "advance", amount: 270, currency: "GEL" },
    ], PROD_FX);
    expect(bs.find((b) => b.guide === "Ali")!.complete).toBe(false);
    expect(bs.find((b) => b.guide === "Nino")!.complete).toBe(true);
    expect(bs.find((b) => b.guide === "Nino")!.heldUSD).toBe(100);
  });

  it("19. optional tours: an unrateable optional leaves ALL five USD figures, not just one", () => {
    const base: OptionalTour = {
      channel: "operator_sold", price_pp: 100, cost_pp: 40, currency: "USD",
      min_pax: 1, pax: 2, guide_pct: 10, tl_pct: 5,
    };
    const t = optionalsTotals([base, { ...base, currency: "zzz" }], PROD_FX);
    expect(t.sellUSD).toBe(200);
    expect(t.costUSD).toBe(80);
    expect(t.guideCommUSD).toBe(20);
    expect(t.tlCommUSD).toBe(10);
    expect(t.profitUSD).toBe(90);
    expect(t.operatorSoldSellUSD).toBe(200);
    expect(t.untranslatedRows).toBe(1);
    // The bucket carries the NET PROFIT — the figure that would otherwise have reached the P&L.
    expect(t.buckets).toEqual([{ currency: "ZZZ", amount: 90, rows: 1 }]);
  });

  it("19b. the optional CATALOGUE path refuses in the same way, and shows no margin", () => {
    const opt = { price_pp: 100, guide_kind: "pct" as const, guide_val: 10, tl_kind: "pct" as const, tl_val: 0, op_kind: "pct" as const, op_val: 0 };
    const good = optionalPL(opt, [{ amount: 17, basis: "pp" as const, currency: "AZN" }], 2, "onsite");
    expect(good.cost).toBe(10);
    expect(good.net).toBe(80);
    expect(good.complete).toBe(true);
    const bad = optionalPL(opt, [{ amount: 30, basis: "pp" as const, currency: "zzz" }], 2, "onsite");
    expect(bad.cost).toBe(0);
    expect(bad.net).toBeNull();        // no margin at all, rather than a margin that looks decided
    expect(bad.buckets).toEqual([{ currency: "ZZZ", amount: 30, rows: 1 }]);
  });

  it("19c. a GROUP-basis catalogue cost is bucketed WHOLE, never divided by pax first", () => {
    // Dividing money we have just declined to value is the quiet arithmetic this slice removes.
    const c = costPP([{ amount: 90, basis: "group", currency: "zzz" }], 3, CATALOG_FX);
    expect(c.usd).toBe(0);
    expect(c.buckets).toEqual([{ currency: "ZZZ", amount: 90, rows: 1 }]);
  });

  it("20. cost-sheet variance is UNAVAILABLE, not zero, when the line cannot be valued", () => {
    const l = { supplier_id: "s1", expected_amount: 25, amount: 30, currency: "zzz", status: "active" };
    const r = lineRecon(l, PROD_FX);
    expect(r.translated).toBe(false);
    expect(r.expectedUSD).toBeNull();
    expect(r.actualUSD).toBeNull();
    // The old code produced expected = actual = face value, hence variance EXACTLY 0.00 — a line
    // that looked perfectly reconciled precisely because neither side could be priced.
    expect(r.varianceUSD).toBeNull();
    expect(r.varianceUSD).not.toBe(0);
  });

  it("20b. the reconciliation totals exclude the line, bucket its ACTUAL, and do not blame it", () => {
    const lines = [
      { supplier_id: "s1", expected_amount: 170, amount: 340, currency: "AZN", status: "active" },
      { supplier_id: "s1", expected_amount: 25, amount: 30, currency: "zzz", status: "active" },
    ];
    const t = reconTotals(lines, PROD_FX);
    expect(t.expectedUSD).toBe(100);
    expect(t.actualUSD).toBe(200);
    expect(t.varianceUSD).toBe(100);
    expect(t.buckets).toEqual([{ currency: "ZZZ", amount: 30, rows: 1 }]);
    expect(t.untranslatedRows).toBe(1);
    // `unexplained` is a DATA-QUALITY count about missing reason codes. An untranslatable line has
    // no variance to leave unexplained, so counting it there would blame the wrong rule.
    expect(t.unexplained).toBe(1);
    const [s] = reconcileBySupplier(lines, PROD_FX);
    expect(s.lines).toBe(1);
    expect(s.complete).toBe(false);
  });

  it("21. a P&L built on an incomplete cost total keeps its figure and stops calling itself final", () => {
    const costs = [row(170, "AZN"), row(30, "zzz")];
    const t = sumCostUSD(costs, PROD_FX);
    const pl = reservationPL(1000, t.usd, 0, t.complete);
    expect(pl.cost).toBe(100);
    expect(pl.profit).toBe(900);
    expect(pl.complete).toBe(false);
    // A reservation with nothing to convert is unchanged, and still says so.
    expect(reservationPL(1000, 100, 0).complete).toBe(true);
  });
});

/* ── 22–24: the report and its exports ──────────────────────────────────────────────────────── */

const EXPORT_ROW = {
  code: "R-1", office: "AZ", partner: "P", start: "2026-09-01", status: "Confirmed",
  revenue: 1000, revenueBasis: "Confirmed", ar: 0,
  cost: 100, opIncome: 0, profit: 900, ap: 100,
  untranslatedRows: 1, untranslatedAmounts: "ZZZ 30.00",
};
const EXPORT_TOTALS = {
  confirmedRevenue: 1000, estimateRevenue: 0, unavailableCount: 0, ar: 0,
  cost: 100, opIncome: 0, confirmedProfit: 900, estimateProfit: 0, ap: 100,
  untranslatedRows: 1, untranslatedAmounts: "ZZZ 30.00",
};

describe("MONEYCURR-04 §5 — reports and exports", () => {
  it("22. a report row's cost is the TRANSLATED cost and it carries the gap beside it", () => {
    const costTotal = sumCostUSD([row(170, "AZN"), row(30, "zzz")], PROD_FX);
    expect(costTotal.usd).toBe(100);
    expect(costTotal.untranslatedRows).toBe(1);
    // A summary over several such rows merges their buckets by currency and counts every row.
    const merged = sumCostUSD([row(30, "zzz"), row(50, "ZZZ"), row(120, "TRY")], PROD_FX);
    expect(merged.buckets).toEqual([
      { currency: "TRY", amount: 120, rows: 1 },
      { currency: "ZZZ", amount: 80, rows: 2 },
    ]);
  });

  it("23. every finance-gated CSV carries the two columns, LAST, and with real values", () => {
    const main = serializeReportCsv([EXPORT_ROW], EXPORT_TOTALS, true);
    const head = main.split("\r\n")[0];
    expect(head.endsWith("Untranslated rows,Untranslated amounts")).toBe(true);
    expect(main).toContain("ZZZ 30.00");
    // Additive: every column the export had is still present, still in order, still ahead of these.
    expect(head).toContain("Code,Office,Partner,Start,Status,Revenue (USD),Revenue basis,Cost (USD),Op.income (USD),Profit (USD),AR (USD),AP (USD),");

    const office = serializeByOfficeCsv([{
      office: "AZ", count: 1, confirmedRevenue: 1000, estimateRevenue: 0, unavailableCount: 0,
      cost: 100, confirmedProfit: 900, estimateProfit: 0,
      untranslatedRows: 2, untranslatedAmounts: "TRY 120.00, ZZZ 30.00",
    }]);
    expect(office.split("\r\n")[0].endsWith("Untranslated rows,Untranslated amounts")).toBe(true);
    expect(office).toContain('"TRY 120.00, ZZZ 30.00"'); // RFC 4180 quoting, because it has a comma

    for (const label of ["Month", "Partner"] as const) {
      const g = serializeReportGroupCsv(label, [{
        key: "2026-09", count: 1, confirmedRevenue: 1000, estimateRevenue: 0, unavailableCount: 0,
        ar: 0, cost: 100, opIncome: 0, confirmedProfit: 900, estimateProfit: 0, ap: 0,
        untranslatedRows: 1, untranslatedAmounts: "ZZZ 30.00",
      }], true);
      expect(g.split("\r\n")[0].endsWith("Untranslated rows,Untranslated amounts")).toBe(true);
      expect(g).toContain("ZZZ 30.00");
    }
  });

  it("23b. a complete row writes EMPTY cells — never a 0 and never a dash", () => {
    const clean = { ...EXPORT_ROW, untranslatedRows: 0, untranslatedAmounts: "" };
    const csv = serializeReportCsv([clean], { ...EXPORT_TOTALS, untranslatedRows: 0, untranslatedAmounts: "" }, true);
    const dataRow = csv.split("\r\n")[1];
    // Only the LAST TWO cells are this test's business: an Op.income of 0 further left is a real
    // zero and must stay one. An empty pair is the absence of a gap, and "0"/"—" would both read
    // as a figure to a consumer counting untranslated rows.
    const cells = dataRow.split(",");
    expect(cells.slice(-2)).toEqual(["", ""]);
    expect(csv).not.toContain("—");
  });

  it("24. FINANCE GATING IS PRESERVED, NOT WIDENED — the columns are ABSENT when canP is false", () => {
    // Buckets are built from cost lines, supplier payments, commissions and optionals. A role that
    // may not see those figures may not see what was excluded from them either.
    const gated = serializeReportCsv([EXPORT_ROW], EXPORT_TOTALS, false);
    expect(gated).not.toContain("Untranslated rows");
    expect(gated).not.toContain("Untranslated amounts");
    expect(gated).not.toContain("ZZZ 30.00");
    const g = serializeReportGroupCsv("Month", [{
      key: "2026-09", count: 1, confirmedRevenue: 1000, estimateRevenue: 0, unavailableCount: 0, ar: 0,
      untranslatedRows: 1, untranslatedAmounts: "ZZZ 30.00",
    }], false);
    expect(g).not.toContain("Untranslated");
    expect(g).not.toContain("ZZZ");
  });
});

/* ── 25–28: arithmetic that must not have changed ───────────────────────────────────────────── */

describe("MONEYCURR-04 §6 — numbers that must behave exactly as before", () => {
  it("25. a valid ZERO amount is translated, not bucketed — zero is a rate question, not a gap", () => {
    const t = sumCostUSD([row(0, "AZN"), row(0, "USD")], PROD_FX);
    expect(t.usd).toBe(0);
    expect(t.translatedRows).toBe(2);
    expect(t.complete).toBe(true);
    expect(t.buckets).toEqual([]);
  });

  it("26. a NEGATIVE amount still converts — its validity is a different rule's business", () => {
    // Refunds, credit notes and corrections are negative on purpose. This slice decides what an
    // amount is WORTH, never whether it is allowed; that guard lives with the write path.
    expect(rowUSD(row(-170, "AZN"), PROD_FX)).toBe(-100);
    expect(sumCostUSD([row(-170, "AZN"), row(340, "AZN")], PROD_FX).usd).toBe(100);
    expect(rowUSD(row(-30, "zzz"), PROD_FX)).toBeNull();
  });

  it("27. rounding is unchanged: each row to cents, then summed (the ALPHA-003 basis)", () => {
    expect(rowUSD(row(10, "AZN"), { USD: 1, AZN: 3 })).toBe(3.33);
    expect(sumCostUSD([row(10, "AZN"), row(10, "AZN"), row(10, "AZN")], { USD: 1, AZN: 3 }).usd).toBe(9.99);
    expect(sumCostUSD([row(0.005, "USD")], PROD_FX).usd).toBe(0.01);
    // Buckets round the same way, so a face value cannot show more precision than a translated one.
    expect(usdTotal([row(0.005, "ZZZ"), row(0.005, "ZZZ")], PROD_FX).buckets[0].amount).toBe(0.01);
  });

  it("28. neither the caller's rows nor the FX table is mutated — values ORDER included", () => {
    const rows = [row(900, "ZZZ"), row(170, "AZN"), row(5, "USD")];
    const snapshot = rows.map((r) => ({ ...r }));
    const identities = [...rows];
    const fx = { ...PROD_FX };
    sumCostUSD(rows, fx);
    supplierBalances(rows.map((r) => ({ ...r, supplier_id: "s" })), [], fx);
    guideBalances(rows.map((r) => ({ ...r, guide_name: "g", kind: "advance" })), fx);
    reconTotals(rows.map((r) => ({ ...r, supplier_id: "s", expected_amount: 1, status: "active" })), fx);
    expect(rows).toEqual(snapshot);
    expect(rows.every((r, i) => r === identities[i])).toBe(true);
    expect(fx).toEqual(PROD_FX);
  });
});

/* ── 29–30: production shapes, and the regression that proves the change ────────────────────── */

describe("MONEYCURR-04 §7 — the live rows, and the old rule failing", () => {
  /** The five malformed rows that exist in production TODAY, read-only, unedited by this slice. */
  const LIVE_MALFORMED = [
    { table: "reservation_cost", amount: 30, currency: "zzz" },
    { table: "payment", amount: 50, currency: "zzz" },
    { table: "payment", amount: 10, currency: "TESTER M02" },
    { table: "guide_cash", amount: 80, currency: "zzz" },
    { table: "optional_tour", amount: 20, currency: "zzz" },
  ];

  it("29. every live malformed row is now untranslated — and none of them is edited by this code", () => {
    for (const r of LIVE_MALFORMED) {
      expect(rowUSD({ amount: r.amount, currency: r.currency }, PROD_FX), r.table).toBeNull();
    }
    const t = usdTotal(LIVE_MALFORMED.map((r) => ({ amount: r.amount, currency: r.currency })), PROD_FX);
    expect(t.usd).toBe(0);
    expect(t.untranslatedRows).toBe(5);
    expect(t.buckets).toEqual([
      { currency: "TESTER M02", amount: 10, rows: 1 },
      { currency: "ZZZ", amount: 180, rows: 4 },
    ]);
  });

  it("30. REGRESSION — the old `?? 1` answer is now provably wrong, and this test fails if it returns", () => {
    const rows = [
      row(115, "USD"),   // real: $115
      row(170, "AZN"),   // real: $100 at 1.70
      row(30, "zzz"),    // real: nobody knows
      row(1200, "TRY"),  // real: nobody knows — production carries no TRY rate
    ];
    // What the code did before this slice, reproduced here so the difference is a number and not
    // an assertion about intent:
    const OLD = rows.reduce((s, r) => s + r.amount / ((PROD_FX as Record<string, number>)[r.currency] ?? 1), 0);
    expect(OLD).toBe(1445);            // $115 + $100 + "$30" + "$1200"
    const now = sumCostUSD(rows, PROD_FX);
    expect(now.usd).toBe(215);         // only the money that is actually dollars
    expect(now.usd).not.toBe(OLD);
    expect(OLD - now.usd).toBe(1230);  // the exact amount the old rule invented
    expect(now.buckets).toEqual([
      { currency: "TRY", amount: 1200, rows: 1 },
      { currency: "ZZZ", amount: 30, rows: 1 },
    ]);
  });

  // PRECISION, because the difference matters and the round number is the misleading one. $190 is
  // the FACE VALUE of the five malformed rows added up 1:1 — what the old rule would have called
  // dollars if each row were counted once. It is NOT the effect on the screens, which is larger in
  // one place and smaller in another: the `zzz 30.00` cost line is CANCELLED and was already
  // excluded from every total, while the `zzz` optional's 20.00 cost_pp drives a 90.00 net profit
  // through the optionals economics. The read-only before/after in the PR states the per-screen
  // figures; this assertion states only what it can, which is the arithmetic on the amounts.
  it("30b. the five live rows, at face value, are $190 the old rule would have called dollars", () => {
    const live = LIVE_MALFORMED.map((r) => ({ amount: r.amount, currency: r.currency }));
    const OLD = live.reduce((s, r) => s + r.amount / ((PROD_FX as Record<string, number>)[r.currency] ?? 1), 0);
    expect(OLD).toBe(190);
    expect(usdTotal(live, PROD_FX).usd).toBe(0);
  });
});
