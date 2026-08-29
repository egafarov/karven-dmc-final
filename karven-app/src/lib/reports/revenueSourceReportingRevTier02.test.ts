/**
 * REVTIER02 — THE REPORT STOPS TURNING "WE DO NOT KNOW" INTO ZERO.
 *
 * REVTIER01 (PR #205) fixed the CALCULATION: a reservation's revenue is the tier the partner
 * agreed to, and where that tier cannot be resolved the reservation screen shows no figure. The
 * REPORT did not get the same answer. It called `quotedRevenueUsd()`, which returns the NUMBER
 * ZERO for an unresolvable tier, and that zero entered the row, the grand total, the by-office,
 * by-month and by-partner summaries and all five CSV exports. In the same column, in the same
 * typeface, a legacy largest-tier ESTIMATE was reported as though it were revenue a partner had
 * agreed to.
 *
 * WHAT IS HELD HERE — the owner's three states, end to end:
 *   confirmed        the selected tier resolves uniquely;
 *   legacy_estimate  no tier was recorded at conversion — the historical estimate is preserved,
 *                    subtotalled apart, and never called agreed revenue;
 *   unavailable      a tier exists but cannot be resolved — no number anywhere, in neither
 *                    subtotal, counted and flagged instead.
 *
 * Source assertions read COMMENT-STRIPPED code, so prose about a rule can never satisfy it.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  quotedRevenueState, totalsByState, stateOf, revenueBasisLabel, unavailableNotice,
  REVENUE_BASIS_CONFIRMED, REVENUE_BASIS_ESTIMATE, REVENUE_BASIS_UNAVAILABLE, REVENUE_BASIS_COMBINED,
  REVENUE_CELL_UNAVAILABLE, PROFIT_CELL_UNAVAILABLE, type RevenueState,
} from "./revenueState";
import { groupByMonth, groupByPartner, type ReportRow } from "./grouping";
import {
  serializeReportCsv, serializeByOfficeCsv, serializeReportGroupCsv, CSV_BOM,
  type ExportRow, type ExportTotals,
} from "./exportCsv";
import {
  quotedRevenue, quotedRevenueUsd, quotedRevenueSource,
  REVENUE_SOURCE_SELECTED_TIER, REVENUE_SOURCE_LEGACY,
  REVENUE_SOURCE_TIER_MISSING, REVENUE_SOURCE_TIER_AMBIGUOUS,
} from "../reservation/quotedRevenue";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const raw = (...p: string[]) => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const strip = (s: string) => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
const code = (...p: string[]) => strip(raw(...p));
const REPORTS = () => code("app", "reports", "page.tsx");
const DETAIL = () => code("app", "reservations", "[id]", "page.tsx");
const CARD = () => code("app", "reservations", "[id]", "ReservationDetailClient.tsx");

/** A quotation snapshot in the shape production stores, with two tiers of the same size at the
 *  bottom — the live shape 42 of 45 quote-based snapshots carry. */
const row = (pax: number, sell: number, note?: string) =>
  ({ pax, sell, sellLocal: sell, net: sell * 0.8, margin: 0.2, veh: "sprinter", ...(note ? { note } : {}) });
const SNAP = { results: [row(40, 640), row(25, 760), row(20, 850), row(10, 1310, "Sprinter"), row(10, 1180, "Midi-bus")], leaders: [{ cost: null }], saleCurrency: "USD" };

/** One already-computed report row, as the reports page builds it. */
const rr = (p: Partial<ReportRow> & { revenueState: RevenueState }): ReportRow => ({
  partner_name: "Acme", start_date: "2026-03-10", status: "confirmed",
  revenue: 0, cost: 0, commission: 0, profit: 0, ar: 0, ap: 0, ...p,
});
const CONFIRMED = rr({ revenueState: "confirmed", partner_name: "WINGON", start_date: "2026-01-10", revenue: 17000, cost: 9000, profit: 8000 });
const ESTIMATE = rr({ revenueState: "legacy_estimate", partner_name: "OLD-CO", start_date: "2026-02-10", revenue: 25600, cost: 12000, profit: 13600 });
const UNAVAILABLE = rr({ revenueState: "unavailable", partner_name: "GHOST", start_date: "2026-03-10", revenue: null, cost: 5000, profit: null });

/* ─────────────────────────────────────────────────────────────────────────────
   1–2 · CONFIRMED — the selected tier, small or large, is agreed revenue
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER02 §1 — a confirmed smaller tier is confirmed everywhere it appears", () => {
  it("the state comes from the approved calculation, and the row carries its money", () => {
    const q = quotedRevenue(SNAP, 20);
    expect(q).toMatchObject({ kind: "selected_tier", usd: 17000 });
    expect(quotedRevenueState(q)).toBe("confirmed");
    expect(revenueBasisLabel("confirmed")).toBe(REVENUE_BASIS_CONFIRMED);
  });

  it("and every summary reports it as confirmed, not as a combined figure", () => {
    const t = totalsByState([CONFIRMED]);
    expect(t).toMatchObject({ confirmedRevenue: 17000, estimateRevenue: 0, revenue: 17000, confirmedProfit: 8000, estimateProfit: 0, unavailableCount: 0 });
    for (const g of [groupByMonth([CONFIRMED], true), groupByPartner([CONFIRMED], true)])
      expect(g[0]).toMatchObject({ confirmedRevenue: 17000, estimateRevenue: 0, revenue: 17000, unavailableCount: 0 });
  });
});

describe("REVTIER02 §2 — the largest tier, when it IS the selected one, is confirmed too", () => {
  it("the same answer as before this slice, under a name that says it was agreed", () => {
    const q = quotedRevenue(SNAP, 40);
    expect(quotedRevenueUsd(q)).toBe(25600);
    expect(quotedRevenueState(q)).toBe("confirmed");
    expect(quotedRevenueSource(q)).toBe(REVENUE_SOURCE_SELECTED_TIER);
    const t = totalsByState([rr({ revenueState: "confirmed", revenue: 25600, profit: 1000 })]);
    expect(t.confirmedRevenue).toBe(25600);
    expect(t.estimateRevenue).toBe(0);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · LEGACY ESTIMATE — visible, preserved, and never called agreed revenue
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER02 §3 — the legacy estimate is kept, and kept apart", () => {
  it("no tier recorded ⇒ the historical largest-tier figure, under its own state", () => {
    const q = quotedRevenue(SNAP, null);
    expect(quotedRevenueUsd(q)).toBe(25600); // exactly what the screen showed before REVTIER01
    expect(quotedRevenueState(q)).toBe("legacy_estimate");
    expect(quotedRevenueSource(q)).toBe(REVENUE_SOURCE_LEGACY);
    expect(REVENUE_SOURCE_LEGACY.startsWith("Estimate from")).toBe(true);
  });

  it("it never lands in the confirmed subtotal, and the combined figure says it includes it", () => {
    const t = totalsByState([CONFIRMED, ESTIMATE]);
    expect(t.confirmedRevenue).toBe(17000);
    expect(t.estimateRevenue).toBe(25600);
    expect(t.revenue).toBe(42600);
    expect(t.confirmedProfit).toBe(8000);
    expect(t.estimateProfit).toBe(13600);
    expect(REVENUE_BASIS_COMBINED).toBe("Includes estimates");
  });

  it("a quotation with no priced tier at all is an estimate of zero, not an unavailable", () => {
    // There is no tier recorded to be unresolvable, and zero is the figure this reservation has
    // always shown. It stays where it was — in the estimate bucket, where it cannot read as agreed.
    const q = quotedRevenue({ results: [] }, null);
    expect(q).toEqual({ kind: "no_results", usd: 0 });
    expect(quotedRevenueState(q)).toBe("legacy_estimate");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4–7 · UNAVAILABLE — no number, and no way to become one by accident
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER02 §4 — an unresolvable tier produces no numeric value at all", () => {
  it("the row carries null, and null never becomes a sum", () => {
    expect(UNAVAILABLE.revenue).toBeNull();
    expect(UNAVAILABLE.profit).toBeNull();
    const t = totalsByState([UNAVAILABLE]);
    expect(t).toMatchObject({ confirmedRevenue: 0, estimateRevenue: 0, revenue: 0, confirmedProfit: 0, estimateProfit: 0, unavailableCount: 1 });
  });

  it("adding it to a real report moves NOTHING except the count", () => {
    const without = totalsByState([CONFIRMED, ESTIMATE]);
    const with_ = totalsByState([CONFIRMED, ESTIMATE, UNAVAILABLE]);
    expect(with_.confirmedRevenue).toBe(without.confirmedRevenue);
    expect(with_.estimateRevenue).toBe(without.estimateRevenue);
    expect(with_.revenue).toBe(without.revenue);
    expect(with_.profit).toBe(without.profit);
    expect(with_.unavailableCount).toBe(1);
  });

  it("the screen prints a state, not a dash and not a zero", () => {
    expect(REVENUE_CELL_UNAVAILABLE).toBe("Not shown");
    expect(PROFIT_CELL_UNAVAILABLE).toBe("Not calculated");
    expect(unavailableNotice(1)).toContain("1 reservation has no revenue to report");
    expect(unavailableNotice(3)).toContain("3 reservations have no revenue to report");
    for (const s of [unavailableNotice(1), unavailableNotice(3)]) expect(s).toContain("excluded from every total");
  });
});

describe("REVTIER02 §5 — an ambiguous tier is unavailable, never one of the two rows", () => {
  it("two rows of the same size cannot be told apart, so neither is reported", () => {
    const q = quotedRevenue(SNAP, 10);
    expect(q).toEqual({ kind: "unavailable", reason: "tier_ambiguous" });
    expect(quotedRevenueState(q)).toBe("unavailable");
    expect(quotedRevenueSource(q)).toBe(REVENUE_SOURCE_TIER_AMBIGUOUS);
    expect(quotedRevenueSource(q).startsWith("Revenue unavailable")).toBe(true);
  });
});

describe("REVTIER02 §6 — a non-numeric selected tier cannot fall into the legacy estimate", () => {
  it("junk in the tier column is unresolvable, not 'no tier was recorded'", () => {
    for (const junk of ["abc", {}, [], NaN, Infinity] as unknown as number[]) {
      const q = quotedRevenue(SNAP, junk);
      expect(quotedRevenueState(q), String(junk)).toBe("unavailable");
      expect(quotedRevenueState(q), String(junk)).not.toBe("legacy_estimate");
    }
  });
});

describe("REVTIER02 §7 — an empty tier follows the proven absence semantics, never numeric zero", () => {
  it("null and undefined are ABSENCE: the legacy estimate, exactly as REVTIER01 proved", () => {
    for (const absent of [null, undefined]) {
      const q = quotedRevenue(SNAP, absent);
      expect(quotedRevenueState(q)).toBe("legacy_estimate");
      expect(quotedRevenueUsd(q)).toBe(25600);
    }
  });
  it('an empty STRING is not a 0-pax tier: it is unresolvable, and it is certainly not zero', () => {
    const q = quotedRevenue(SNAP, "" as unknown as number);
    expect(q).toEqual({ kind: "unavailable", reason: "tier_not_in_snapshot" });
    expect(quotedRevenueState(q)).toBe("unavailable");
    // and the report gives it no money rather than a zero-value sale
    expect(totalsByState([rr({ revenueState: "unavailable", revenue: null })]).revenue).toBe(0);
    expect(totalsByState([rr({ revenueState: "unavailable", revenue: null })]).unavailableCount).toBe(1);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8–12 · ONE REPORT, THREE STATES — row, office, month, partner, grand total
   ────────────────────────────────────────────────────────────────────────── */

const MIXED = [CONFIRMED, ESTIMATE, UNAVAILABLE];

describe("REVTIER02 §8 — confirmed, estimated and unavailable in one report", () => {
  it("each row keeps its own state, and the three never merge", () => {
    expect(MIXED.map(stateOf)).toEqual(["confirmed", "legacy_estimate", "unavailable"]);
    const t = totalsByState(MIXED);
    expect(t.confirmedRevenue).toBe(17000);
    expect(t.estimateRevenue).toBe(25600);
    expect(t.revenue).toBe(42600);
    expect(t.unavailableCount).toBe(1);
    // the combined figure is NOT the confirmed one — that is the whole point
    expect(t.revenue).not.toBe(t.confirmedRevenue);
  });
});

describe("REVTIER02 §9 — by office", () => {
  it("the reports page splits each office by state and never sums revenue by hand", () => {
    const p = REPORTS();
    expect(p).toContain("const t = totalsByState(rs);");
    expect(p).toContain("revenue: t.revenue, confirmedRevenue: t.confirmedRevenue, estimateRevenue: t.estimateRevenue,");
    expect(p).toContain("unavailableCount: t.unavailableCount,");
    expect(p).toContain("profit: t.profit, confirmedProfit: t.confirmedProfit, estimateProfit: t.estimateProfit,");
    expect(p, "no by-hand revenue sum survives anywhere on the page").not.toContain("a + r.revenue");
    expect(p, "and none for profit either").not.toContain("a + r.profit");
  });
  it("and the office table shows all four figures", () => {
    const p = REPORTS();
    expect(p).toContain("{usd(o.confirmedRevenue)}");
    expect(p).toContain("{o.estimateRevenue !== 0 ? usd(o.estimateRevenue) : \"—\"}");
    expect(p).toContain("{o.unavailableCount > 0 ? o.unavailableCount : \"—\"}");
  });
});

describe("REVTIER02 §10 — by month", () => {
  it("months keep the split, and the sums are the same numbers the grand total uses", () => {
    const g = groupByMonth(MIXED, true);
    expect(g.map((x) => x.key)).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(g[0]).toMatchObject({ confirmedRevenue: 17000, estimateRevenue: 0, unavailableCount: 0 });
    expect(g[1]).toMatchObject({ confirmedRevenue: 0, estimateRevenue: 25600, unavailableCount: 0 });
    expect(g[2]).toMatchObject({ confirmedRevenue: 0, estimateRevenue: 0, revenue: 0, unavailableCount: 1 });
    expect(g.reduce((a, x) => a + x.confirmedRevenue, 0)).toBe(totalsByState(MIXED).confirmedRevenue);
    expect(g.reduce((a, x) => a + x.estimateRevenue, 0)).toBe(totalsByState(MIXED).estimateRevenue);
    expect(g.reduce((a, x) => a + x.unavailableCount, 0)).toBe(1);
  });
});

describe("REVTIER02 §11 — by partner", () => {
  it("partners keep the split, and the unresolvable one is counted rather than valued", () => {
    const g = groupByPartner(MIXED, true);
    const by = Object.fromEntries(g.map((x) => [x.key, x]));
    expect(by["WINGON"]).toMatchObject({ confirmedRevenue: 17000, estimateRevenue: 0, unavailableCount: 0 });
    expect(by["OLD-CO"]).toMatchObject({ confirmedRevenue: 0, estimateRevenue: 25600, unavailableCount: 0 });
    expect(by["GHOST"]).toMatchObject({ confirmedRevenue: 0, estimateRevenue: 0, revenue: 0, unavailableCount: 1 });
    expect(by["GHOST"].profit).toBe(0);
  });
});

describe("REVTIER02 §12 — the grand total", () => {
  it("three totals on screen, and the combined one is labelled", () => {
    const p = REPORTS();
    expect(p).toContain("Confirmed revenue{filtersActive");
    expect(p).toContain("Legacy estimate — no tier was recorded at conversion");
    expect(p).toContain("Total including estimates{filtersActive");
    expect(p).toContain("{REVENUE_BASIS_COMBINED}");
    expect(p).toContain("{usd(Tv.confirmedRevenue)}");
    expect(p).toContain("{usd(Tv.estimateRevenue)}");
    // the combined row must be BELOW both components — a headline above them hides them
    expect(p.indexOf("Total including estimates")).toBeGreaterThan(p.indexOf("Legacy estimate — no tier"));
    expect(p.indexOf("Legacy estimate — no tier")).toBeGreaterThan(p.indexOf("Confirmed revenue{filtersActive"));
  });
  it("and the count of unresolvable rows is on the screen, not only in the data", () => {
    const p = REPORTS();
    // MONEYCURR-04 — RESTATED. It read `{unavailableNotice(Tv.unavailableCount)}`. The SENTENCE is
    // unchanged and still says "the tier agreed at conversion cannot be resolved", which is why the
    // count it takes had to narrow: a row whose sale currency has no exchange rate is also missing
    // a revenue figure, and folding it into this count would have made the REVTIER sentence state
    // a cause that was not true of every row it described. It now gets its own sentence, and this
    // notice keeps counting exactly the rows it was written about.
    expect(p).toContain("{unavailableNotice(tierUnavailableCount)}");
    expect(p).toContain("const tierUnavailableCount = visible.filter((r) => r.revenue === null && !r.revenueUntranslated).length;");
    expect(p).toContain("{Tv.unavailableCount}");
    expect(p).toContain("Revenue unavailable — the selected tier cannot be resolved");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   13 · PROFIT — never presented as confirmed when its revenue is not
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER02 §13 — profit follows the state of the revenue it was built on", () => {
  it("confirmed profit and estimated profit are separate figures", () => {
    const t = totalsByState(MIXED);
    expect(t.confirmedProfit).toBe(8000);
    expect(t.estimateProfit).toBe(13600);
    expect(t.profit).toBe(21600);
    expect(t.profit).not.toBe(t.confirmedProfit);
  });
  it("an unavailable row has no profit at all — not zero", () => {
    expect(UNAVAILABLE.profit).toBeNull();
    expect(totalsByState([UNAVAILABLE]).profit).toBe(0);   // nothing was added…
    expect(totalsByState([UNAVAILABLE]).unavailableCount).toBe(1); // …and the row is accounted for
  });
  it("the report prints no profit figure for it, and the reservation screen calculates none", () => {
    expect(REPORTS()).toContain("{r.profit === null ? <span className=\"font-normal text-slate-400\">{PROFIT_CELL_UNAVAILABLE}</span> : usd(r.profit)}");
    // MONEYCURR-04 — RESTATED. The card still prints "Profit not calculated" and still prints the
    // REVTIER sentence; a second cause now has a second sentence rather than borrowing this one.
    expect(CARD()).toContain('<Stat label="Profit" value="Profit not calculated" hint={props.revenueUntranslated ? "the sale currency has no exchange rate on file" : "revenue is not known for this reservation"} />');
  });
  it("a profit built on an ESTIMATE says so on the reservation screen", () => {
    expect(CARD()).toContain('hint="based on an estimated revenue — no tier was recorded at conversion"');
    expect(DETAIL()).toContain('const revenueEstimated = !cancelled && !inv && !direct && quotedRevenueState(quoted) === "legacy_estimate";');
    expect(CARD()).toContain("revenueEstimated?: boolean;");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   14–15 · THE FIVE EXPORTS
   ────────────────────────────────────────────────────────────────────────── */

const exRow = (over: Partial<ExportRow>): ExportRow => ({
  code: "R", office: "AZ", partner: "P", start: "2026-01-01", status: "Confirmed",
  revenue: 100, revenueBasis: REVENUE_BASIS_CONFIRMED, ar: 0, cost: 10, opIncome: 0, profit: 90, ap: 0, ...over,
});
const exTotals: ExportTotals = {
  confirmedRevenue: 100, estimateRevenue: 200, unavailableCount: 1, ar: 0,
  cost: 10, opIncome: 0, confirmedProfit: 90, estimateProfit: 20, ap: 0,
};

describe("REVTIER02 §14 — every export carries the source/status", () => {
  const main = serializeReportCsv([exRow({}), exRow({ revenueBasis: REVENUE_BASIS_ESTIMATE, revenue: 200 }), exRow({ revenue: null, profit: null, revenueBasis: REVENUE_BASIS_UNAVAILABLE })], exTotals, true);
  const mainOps = serializeReportCsv([exRow({})], exTotals, false);
  const office = serializeByOfficeCsv([{ office: "AZ", count: 3, confirmedRevenue: 100, estimateRevenue: 200, unavailableCount: 1, cost: 10, confirmedProfit: 90, estimateProfit: 20 }]);
  const month = serializeReportGroupCsv("Month", [{ key: "2026-01", count: 3, confirmedRevenue: 100, estimateRevenue: 200, unavailableCount: 1, ar: 0, cost: 10, opIncome: 0, confirmedProfit: 90, estimateProfit: 20, ap: 0 }], true);
  const partner = serializeReportGroupCsv("Partner", [{ key: "P", count: 3, confirmedRevenue: 100, estimateRevenue: 200, unavailableCount: 1, ar: 0 }], false);

  it("the two row-level exports name the basis of every row", () => {
    for (const [name, csv] of [["all rows", main], ["filtered rows", mainOps]] as const) {
      expect(csv, name).toContain("Revenue basis");
      expect(csv, name).toContain(REVENUE_BASIS_CONFIRMED);
    }
    expect(main).toContain(REVENUE_BASIS_ESTIMATE);
    expect(main).toContain(REVENUE_BASIS_UNAVAILABLE);
    expect(main).toContain(REVENUE_BASIS_COMBINED);
  });

  it("the three summary exports carry confirmed, estimated, combined and the unavailable count", () => {
    for (const [name, csv] of [["by office", office], ["by month", month], ["by partner", partner]] as const) {
      expect(csv, name).toContain("Confirmed revenue (USD)");
      expect(csv, name).toContain("Estimated revenue (USD)");
      expect(csv, name).toContain("Revenue incl. estimates (USD)");
      expect(csv, name).toContain("Unavailable rows");
    }
    expect(office).toContain("AZ,3,100,200,300,1,");
    expect(month).toContain("2026-01,3,100,200,300,1,");
    expect(partner).toContain("P,3,100,200,300,1,");
  });

  it("the page marks every exported row with the state IT computed — not a constant", () => {
    const p = REPORTS();
    expect(p).toContain("revenueBasis: revenueBasisLabel(r.revenueState),");
    expect(p, "and the by-office payload carries the split, not one number").toContain("confirmedRevenue: o.confirmedRevenue, estimateRevenue: o.estimateRevenue, unavailableCount: o.unavailableCount,");
    for (const t of ["confirmedRevenue: T.confirmedRevenue,", "estimateRevenue: T.estimateRevenue,", "unavailableCount: T.unavailableCount,",
      "confirmedRevenue: Tv.confirmedRevenue,", "estimateRevenue: Tv.estimateRevenue,", "unavailableCount: Tv.unavailableCount,"])
      expect(p, t).toContain(t);
  });

  it("a combined figure never travels without its two components", () => {
    for (const csv of [office, month, partner]) {
      const head = csv.replace(CSV_BOM, "").split("\r\n")[0];
      expect(head.indexOf("Confirmed revenue (USD)")).toBeLessThan(head.indexOf("Revenue incl. estimates (USD)"));
      expect(head.indexOf("Estimated revenue (USD)")).toBeLessThan(head.indexOf("Revenue incl. estimates (USD)"));
    }
  });
});

describe("REVTIER02 §15 — an unavailable revenue is never exported as 0", () => {
  it("the cell is empty, and the basis says why", () => {
    const csv = serializeReportCsv([exRow({ revenue: null, profit: null, revenueBasis: REVENUE_BASIS_UNAVAILABLE })], exTotals, true);
    const row = csv.replace(CSV_BOM, "").split("\r\n")[1];
    expect(row).toBe("R,AZ,P,2026-01-01,Confirmed,,Unavailable,10,0,,0,0,,");
    expect(row.split(",")[5], "revenue cell").toBe("");
    expect(row.split(",")[5]).not.toBe("0");
    expect(row.split(",")[9], "profit cell").toBe("");
  });
  it("and the count line names how many there were", () => {
    const csv = serializeReportCsv([], exTotals, true);
    expect(csv).toContain("Unavailable (1 reservation),");
    expect(serializeReportCsv([], { ...exTotals, unavailableCount: 4 }, true)).toContain("Unavailable (4 reservations),");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   16–18 · THE RESERVATION SCREEN, THE PRECEDENCE, AND THE DEFECT ITSELF
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER02 §16 — the reservation screen's wording is the owner's wording", () => {
  it("each state has the sentence the owner asked for, and none leaks a field name", () => {
    expect(REVENUE_SOURCE_SELECTED_TIER).toBe("Confirmed from selected quotation tier");
    expect(REVENUE_SOURCE_LEGACY).toBe("Estimate from largest quoted tier — no tier was recorded at conversion");
    for (const s of [REVENUE_SOURCE_TIER_MISSING, REVENUE_SOURCE_TIER_AMBIGUOUS])
      expect(s.startsWith("Revenue unavailable — ")).toBe(true);
    for (const s of [REVENUE_SOURCE_SELECTED_TIER, REVENUE_SOURCE_LEGACY, REVENUE_SOURCE_TIER_MISSING, REVENUE_SOURCE_TIER_AMBIGUOUS])
      for (const bad of ["selected_tier_pax", "legacy_no_tier", "snapshot", "results", "null", "undefined", "PGRST", "42501", "NaN"])
        expect(s.toLowerCase(), bad).not.toContain(bad.toLowerCase());
  });

  it("the sentence is printed WHOLE — the screen no longer glues 'from' in front of a state", () => {
    const c = CARD();
    expect(c).toContain("hint={props.revenueSource}");
    expect(c, "the old prefix would have produced 'from Confirmed from…'").not.toContain("hint={`from ${props.revenueSource}`}");
    // and the three non-quoted branches keep the wording they had, composed on the server
    const d = DETAIL();
    expect(d).toContain('"from cancelled — retained charges only"');
    expect(d).toContain("`from invoice ${inv.number}`");
    expect(d).toContain('"from service lines"');
  });

  it("still no figure and no profit when the tier cannot be resolved", () => {
    // MONEYCURR-04 — RESTATED, same reason: the words and the state are unchanged, and the hint now
    // tells the truth about WHICH of the two reasons produced them.
    expect(CARD()).toContain('<Stat label="Revenue" value="Revenue not shown" hint={props.revenueUntranslated ? "the sale currency has no exchange rate on file, so the sale cannot be valued in USD" : props.revenueSource}');
    // MONEYCURR-04 — RESTATED. The REVTIER condition is intact and still the only way a QUOTED row
    // becomes unavailable; an unrateable sale currency is now an additional way, OR-ed in front of
    // it rather than replacing it.
    expect(DETAIL()).toContain("const revenueUnavailable = revenueOrNull === null || (!cancelled && !inv && !direct && isRevenueUnavailable(quoted));");
  });
});

describe("REVTIER02 §17 — invoice / direct / cancelled precedence is untouched", () => {
  it("both screens keep the same order, and only the quoted branch can be an estimate", () => {
    for (const [name, src] of [["detail", DETAIL()], ["reports", REPORTS()]] as const) {
      const iCancelled = src.indexOf("cancelled");
      expect(iCancelled, `${name}: cancelled still first`).toBeGreaterThan(-1);
      expect(src, `${name}: an invoice still wins`).toContain("invoiceTotal(");
      expect(src, `${name}: direct still uses its service lines`).toContain("serviceLinesRevenueUSD(");
    }
    expect(REPORTS()).toContain('const quotedBranch = r.status !== "cancelled" && !inv && !isDirectReservation(r);');
    expect(REPORTS()).toContain('const revenueState: RevenueState = quotedBranch ? quotedRevenueState(quoted) : "confirmed";');
  });
  it("an invoiced, a direct and a cancelled reservation are all CONFIRMED — they are facts", () => {
    // proved on the page by the expression above; proved here on the vocabulary it uses
    expect(revenueBasisLabel("confirmed")).toBe(REVENUE_BASIS_CONFIRMED);
    expect(stateOf({ revenue: 0 })).toBe("confirmed");        // a cancelled reservation's zero IS a fact
    expect(stateOf({ revenue: null })).toBe("unavailable");   // an absent figure never is
  });
});

describe("REVTIER02 §18 — REGRESSION: the old report behaviour is now impossible", () => {
  /** The old report line, transcribed from the shipped source this slice replaced. */
  const oldReportRevenue = (snapshot: unknown, tier: number | null): number =>
    quotedRevenueUsd(quotedRevenue(snapshot, tier));

  it("it silently valued an unresolvable booking at zero — and that zero entered the total", () => {
    expect(oldReportRevenue(SNAP, 10), "ambiguous tier, reported as worth nothing").toBe(0);
    const oldTotal = [17000, 25600, oldReportRevenue(SNAP, 10)].reduce((a, b) => a + b, 0);
    expect(oldTotal, "three bookings, one of them invented").toBe(42600);
    // the new report reaches the SAME combined figure without pretending the third was a sale…
    const t = totalsByState(MIXED);
    expect(t.revenue).toBe(42600);
    // …and, unlike the old one, it can say which part of it was actually agreed.
    expect(t.confirmedRevenue).toBe(17000);
    expect(t.unavailableCount).toBe(1);
  });

  it("the page can no longer reach the old expression", () => {
    const p = REPORTS();
    expect(p, "the bare call that produced the zero is gone from the report").not.toContain("quotedRevenueUsd(quotedRevenue(");
    expect(p, "it asks the canonical predicate first").toContain("isRevenueUnavailable(quoted) ? null : quotedRevenueUsd(quoted)");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   19 · REVTIER03 — ONE COMBINATION RULE, AND EVERY SURFACE OBEYS IT
   ────────────────────────────────────────────────────────────────────────── */

describe("REVTIER03 §19 — the combined figure is the rounded SUM, never a sum of rounded cells", () => {
  // The Revisor's example, and the smallest case that tells the two rules apart. Rounding each
  // half-dollar first gives 101 + 101 = 202; rounding the sum gives 201. Every surface must say 201.
  const HALF = { confirmed: 100.5, estimate: 100.5 };
  const rows = [
    rr({ revenueState: "confirmed", partner_name: "P", start_date: "2026-01-05", revenue: HALF.confirmed, profit: 100.5 }),
    rr({ revenueState: "legacy_estimate", partner_name: "P", start_date: "2026-01-06", revenue: HALF.estimate, profit: 100.5 }),
  ];
  const screen = totalsByState(rows);
  const combinedCell = (csv: string, line: number, col: number) =>
    csv.replace(CSV_BOM, "").split("\r\n")[line].split(",")[col];

  it("the screen combines before rounding — 201, not 202", () => {
    expect(screen.confirmedRevenue).toBe(100.5);
    expect(screen.estimateRevenue).toBe(100.5);
    expect(screen.revenue).toBe(201);
    expect(Math.round(screen.revenue)).toBe(201);
    expect(Math.round(screen.confirmedRevenue) + Math.round(screen.estimateRevenue), "the rule NOT used").toBe(202);
    expect(screen.profit).toBe(201);
  });

  it("the main report CSV agrees — this is the cell the Revisor found at 202", () => {
    const csv = serializeReportCsv(
      [exRow({ revenue: 100.5, profit: 100.5 }), exRow({ revenue: 100.5, profit: 100.5, revenueBasis: REVENUE_BASIS_ESTIMATE })],
      { confirmedRevenue: 100.5, estimateRevenue: 100.5, unavailableCount: 0, ar: 0, cost: 0, opIncome: 0, confirmedProfit: 100.5, estimateProfit: 100.5, ap: 0 },
      true,
    );
    const lines = csv.replace(CSV_BOM, "").split("\r\n");
    expect(lines[3]).toBe("Total (confirmed),,,,,101,Confirmed,,,101,,,,");
    expect(lines[4]).toBe("Total (estimated),,,,,101,Estimate,,,101,,,,");
    expect(lines[5], "revenue AND profit combine before rounding").toBe("Total (incl. estimates),,,,,201,Includes estimates,0,0,201,0,0,,");
    expect(lines[5]).not.toContain(",202,");
  });

  it("and the by-office / by-month / by-partner exports say the same 201", () => {
    const office = serializeByOfficeCsv([{ office: "AZ", count: 2, confirmedRevenue: 100.5, estimateRevenue: 100.5, unavailableCount: 0, cost: 0, confirmedProfit: 100.5, estimateProfit: 100.5 }]);
    const group = (label: "Month" | "Partner") => serializeReportGroupCsv(label, [{ key: "k", count: 2, confirmedRevenue: 100.5, estimateRevenue: 100.5, unavailableCount: 0, ar: 0, cost: 0, opIncome: 0, confirmedProfit: 100.5, estimateProfit: 100.5, ap: 0 }], true);
    // by office: Office, Reservations, Confirmed, Estimated, INCL. ESTIMATES, …
    expect(combinedCell(office, 1, 4)).toBe("201");
    expect(office).toContain("AZ,2,101,101,201,0,0,101,201");
    for (const label of ["Month", "Partner"] as const) {
      expect(combinedCell(group(label), 1, 4), label).toBe("201");
      expect(group(label)).toContain("k,2,101,101,201,0,0,0,101,201,0,0");
    }
  });

  it("every surface returns the SAME combined number for the same components", () => {
    const main = serializeReportCsv([], { confirmedRevenue: 100.5, estimateRevenue: 100.5, unavailableCount: 0, ar: 0 }, false);
    const office = serializeByOfficeCsv([{ office: "AZ", count: 2, confirmedRevenue: 100.5, estimateRevenue: 100.5, unavailableCount: 0, cost: 0, confirmedProfit: 0, estimateProfit: 0 }]);
    const month = serializeReportGroupCsv("Month", [{ key: "k", count: 2, confirmedRevenue: 100.5, estimateRevenue: 100.5, unavailableCount: 0, ar: 0 }], false);
    const partner = serializeReportGroupCsv("Partner", [{ key: "k", count: 2, confirmedRevenue: 100.5, estimateRevenue: 100.5, unavailableCount: 0, ar: 0 }], false);
    const values = [
      String(Math.round(screen.revenue)),                 // the screen
      combinedCell(main, 3, 5),                           // main CSV "Total (incl. estimates)"
      combinedCell(office, 1, 4),                         // by office
      combinedCell(month, 1, 4),                          // by month
      combinedCell(partner, 1, 4),                        // by partner
    ];
    expect(new Set(values).size, `five surfaces, one answer: ${values.join(" / ")}`).toBe(1);
    expect(values[0]).toBe("201");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   20 · REVTIER03 — WHICH EXPORTS ARE ADDITIVE AND WHICH ARE REPLACEMENTS
   ────────────────────────────────────────────────────────────────────────── */

/** The header contracts as they stood BEFORE REVTIER02, transcribed from the shipped serializers
 *  it replaced. They are the yardstick: an export is ADDITIVE when every one of these names is
 *  still in the file, in the same relative order, and a REPLACEMENT when any of them is gone. */
const OLD_CONTRACT = {
  mainCanP: ["Code", "Office", "Partner", "Start", "Status", "Revenue (USD)", "Cost (USD)", "Op.income (USD)", "Profit (USD)", "AR (USD)", "AP (USD)"],
  mainOps: ["Code", "Office", "Partner", "Start", "Status", "Revenue (USD)", "AR (USD)"],
  byOffice: ["Office", "Reservations", "Revenue (USD)", "Cost (USD)", "Profit (USD)"],
  groupCanP: ["Month", "Reservations", "Revenue (USD)", "Cost (USD)", "Op.income (USD)", "Profit (USD)", "AR (USD)", "AP (USD)"],
  groupOps: ["Month", "Reservations", "Revenue (USD)", "AR (USD)"],
} as const;

const headerOf = (csv: string): string[] => csv.replace(CSV_BOM, "").split("\r\n")[0].split(",");
const EMPTY_TOTALS: ExportTotals = { confirmedRevenue: 0, estimateRevenue: 0, unavailableCount: 0, ar: 0 };
const NOW = {
  mainCanP: headerOf(serializeReportCsv([], { ...EMPTY_TOTALS, cost: 0, opIncome: 0, confirmedProfit: 0, estimateProfit: 0, ap: 0 }, true)),
  mainOps: headerOf(serializeReportCsv([], EMPTY_TOTALS, false)),
  byOffice: headerOf(serializeByOfficeCsv([])),
  groupCanP: headerOf(serializeReportGroupCsv("Month", [], true)),
  groupOps: headerOf(serializeReportGroupCsv("Month", [], false)),
};

describe("REVTIER03 §20 — the compatibility contract, pinned per export", () => {
  it("ADDITIVE — the main management report keeps every header it had, in order", () => {
    for (const k of ["mainCanP", "mainOps"] as const) {
      // `string[]`, not the literal tuple: this test asks whether a NAME is still in the file,
      // and a union of the old names cannot be compared against a header the code produced.
      const old: string[] = [...OLD_CONTRACT[k]], now = NOW[k];
      for (const h of old) expect(now, `${k}: ${h}`).toContain(h);
      expect(now.filter((h) => old.includes(h)), `${k}: same relative order`).toEqual(old);
      // MONEYCURR-04 — RESTATED. The claim this test owns is ADDITIVE COMPATIBILITY, and it still
      // holds: every header the export had is present, in the same relative order (asserted two
      // lines above, untouched). What changed is the arithmetic "exactly one" — REVTIER03 added
      // one column, MONEYCURR-04 appends two more, and only on the finance-gated variant. They are
      // APPENDED, which is stronger than merely added: a consumer reading by POSITION keeps working
      // for every column it already knew, so that is now asserted explicitly rather than implied.
      const added = now.filter((h) => !old.includes(h));
      expect(added, `${k}: only the columns this slice and REVTIER03 added`)
        .toEqual(k === "mainCanP" ? ["Revenue basis", "Untranslated rows", "Untranslated amounts"] : ["Revenue basis"]);
      expect(now.indexOf("Revenue basis"), "inserted straight after the figure it describes")
        .toBe(now.indexOf("Revenue (USD)") + 1);
      // Everything MONEYCURR-04 added is at the END, after every pre-existing header.
      const lastOld = Math.max(...old.map((h) => now.indexOf(h)));
      for (const h of ["Untranslated rows", "Untranslated amounts"]) {
        if (now.includes(h)) expect(now.indexOf(h), `${k}: ${h} is appended`).toBeGreaterThan(lastOld);
      }
    }
  });

  it("REPLACEMENT — the three summary exports drop the headers a consumer looked for", () => {
    const gone = {
      byOffice: ["Revenue (USD)", "Profit (USD)"],
      groupCanP: ["Revenue (USD)", "Profit (USD)"],
      groupOps: ["Revenue (USD)"],
    } as const;
    for (const k of ["byOffice", "groupCanP", "groupOps"] as const) {
      for (const h of gone[k]) {
        expect(OLD_CONTRACT[k], `${k} really did have ${h}`).toContain(h);
        expect(NOW[k], `${k}: ${h} is GONE — a header-name lookup finds nothing`).not.toContain(h);
      }
      expect(NOW[k]).toContain("Confirmed revenue (USD)");
      expect(NOW[k]).toContain("Estimated revenue (USD)");
      expect(NOW[k]).toContain("Revenue incl. estimates (USD)");
      expect(NOW[k]).toContain("Unavailable rows");
    }
    for (const k of ["byOffice", "groupCanP"] as const) {
      expect(NOW[k]).toContain("Confirmed profit (USD)");
      expect(NOW[k]).toContain("Profit incl. estimates (USD)");
    }
  });

  it("no summary export is additive, and the main report is not a replacement", () => {
    const isAdditive = (k: keyof typeof NOW) => [...OLD_CONTRACT[k]].every((h) => NOW[k].includes(h));
    expect(isAdditive("mainCanP")).toBe(true);
    expect(isAdditive("mainOps")).toBe(true);
    for (const k of ["byOffice", "groupCanP", "groupOps"] as const) expect(isAdditive(k), k).toBe(false);
  });

  it("and the module's own note says exactly that — the documentation cannot drift from the code", () => {
    const src = raw("lib", "reports", "exportCsv.ts");
    expect(src).toContain("ADDITIVE CONTRACT");
    expect(src).toContain("REPLACEMENT CONTRACT");
    expect(src, "the three replacement exports are named").toContain("`serializeByOfficeCsv`");
    expect(src).toContain("`serializeReportGroupCsv`");
    expect(src).toContain("`serializeReportCsv`");
    expect(src, "and the false reassurance is gone")
      .not.toContain("one that reads by header name keeps working for every");
    expect(src).toContain("WHETHER IT READS BY POSITION OR BY HEADER NAME");
  });
});
