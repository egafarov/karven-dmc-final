// D1.2 — tests for the pure report grouping/filter/sort helpers.
// Guard intent: sums of groups must equal totals of the input rows (no money is
// recalculated), finance fields must never appear for non-canP, and the AP
// quick-filter must be canP-only. No DB, no calculation-module imports.
import { describe, it, expect } from "vitest";
import {
  applyReportFilters, sortReportRows, groupByMonth, groupByPartner,
  isSortAllowed, partnerLabel, NO_PARTNER, type ReportRow,
} from "./grouping";

const row = (p: Partial<ReportRow> & { code?: string; end_date?: string | null; officeCode?: string }): ReportRow & { code?: string; end_date?: string | null; officeCode?: string } => ({
  partner_name: "Acme", start_date: "2026-03-10", status: "confirmed",
  revenue: 0, cost: 0, commission: 0, profit: 0, margin: 0, ar: 0, ap: 0, ...p,
});

const SAMPLE = [
  row({ code: "R1", partner_name: "Acme", start_date: "2026-01-05", status: "confirmed", revenue: 1000, cost: 400, commission: 50, profit: 650, margin: 65, ar: 200, ap: 100 }),
  row({ code: "R2", partner_name: "Acme", start_date: "2026-01-20", status: "option", revenue: 500, cost: 100, commission: 0, profit: 400, margin: 80, ar: 0, ap: 0 }),
  row({ code: "R3", partner_name: "Beta", start_date: "2026-02-01", status: "cancelled", revenue: 0, cost: 300, commission: 0, profit: -300, margin: 0, ar: 0, ap: 300 }),
  row({ code: "R4", partner_name: null, start_date: "2026-02-15", status: "confirmed", revenue: 2000, cost: 900, commission: 100, profit: 1200, margin: 60, ar: 500, ap: 0 }),
];
const total = (rs: ReportRow[]) => rs.reduce((a, r) => ({
  revenue: a.revenue + r.revenue, cost: a.cost + r.cost, opIncome: a.opIncome + r.commission,
  profit: a.profit + r.profit, ar: a.ar + r.ar, ap: a.ap + r.ap,
}), { revenue: 0, cost: 0, opIncome: 0, profit: 0, ar: 0, ap: 0 });

describe("grouping — sums of groups ≡ totals of input (no recalculation)", () => {
  for (const [name, fn] of [["by-month", groupByMonth], ["by-partner", groupByPartner]] as const) {
    it(`${name} (canP): every numeric field sums back to the input total`, () => {
      const g = fn(SAMPLE, true);
      const T = total(SAMPLE);
      expect(g.reduce((a, x) => a + x.revenue, 0)).toBe(T.revenue);
      expect(g.reduce((a, x) => a + (x.cost ?? 0), 0)).toBe(T.cost);
      expect(g.reduce((a, x) => a + (x.opIncome ?? 0), 0)).toBe(T.opIncome);
      expect(g.reduce((a, x) => a + (x.profit ?? 0), 0)).toBe(T.profit);
      expect(g.reduce((a, x) => a + x.ar, 0)).toBe(T.ar);
      expect(g.reduce((a, x) => a + (x.ap ?? 0), 0)).toBe(T.ap);
      expect(g.reduce((a, x) => a + x.count, 0)).toBe(SAMPLE.length);
    });
  }

  it("by-month keys are YYYY-MM in chronological order; missing partner buckets as '—'", () => {
    expect(groupByMonth(SAMPLE, true).map((g) => g.key)).toEqual(["2026-01", "2026-02"]);
    expect(groupByPartner(SAMPLE, true).map((g) => g.key)).toContain(NO_PARTNER);
    expect(partnerLabel(null)).toBe(NO_PARTNER);
  });

  it("group margin uses the existing display convention (profit/revenue; 0 when revenue is 0)", () => {
    const g = groupByMonth(SAMPLE, true);
    const jan = g.find((x) => x.key === "2026-01")!;
    expect(jan.margin).toBe(Math.round(((650 + 400) / (1000 + 500)) * 1000) / 10); // same expression as by-office cell
    const zero = groupByMonth([row({ revenue: 0, profit: -5 })], true)[0];
    expect(zero.margin).toBe(0);
  });

  it("non-canP groups NEVER contain finance fields (cost/opIncome/profit/margin/ap)", () => {
    for (const g of [...groupByMonth(SAMPLE, false), ...groupByPartner(SAMPLE, false)]) {
      expect(g).not.toHaveProperty("cost");
      expect(g).not.toHaveProperty("opIncome");
      expect(g).not.toHaveProperty("profit");
      expect(g).not.toHaveProperty("margin");
      expect(g).not.toHaveProperty("ap");
      expect(Object.keys(g).sort()).toEqual(["ar", "count", "key", "revenue"]);
    }
  });
});

describe("filters", () => {
  it("status + partner + AR>0 filter already computed rows only", () => {
    expect(applyReportFilters(SAMPLE, { statuses: ["confirmed"], canP: true }).map((r) => r.code)).toEqual(["R1", "R4"]);
    expect(applyReportFilters(SAMPLE, { partner: "Acme", canP: true })).toHaveLength(2);
    expect(applyReportFilters(SAMPLE, { partner: NO_PARTNER, canP: true }).map((r) => r.code)).toEqual(["R4"]);
    expect(applyReportFilters(SAMPLE, { arOnly: true, canP: false }).map((r) => r.code)).toEqual(["R1", "R4"]);
  });

  it("AP>0 quick filter is canP-ONLY: silently ignored for non-canP (no leak channel)", () => {
    expect(applyReportFilters(SAMPLE, { apOnly: true, canP: true }).map((r) => r.code)).toEqual(["R1", "R3"]);
    expect(applyReportFilters(SAMPLE, { apOnly: true, canP: false })).toHaveLength(SAMPLE.length); // unfiltered
  });

  it("filtering does not mutate the input array", () => {
    const before = JSON.stringify(SAMPLE);
    applyReportFilters(SAMPLE, { statuses: ["option"], arOnly: true, apOnly: true, canP: true });
    expect(JSON.stringify(SAMPLE)).toBe(before);
  });
});

describe("sorting", () => {
  it("sorts by displayed columns asc/desc and returns a NEW array (input untouched)", () => {
    const before = JSON.stringify(SAMPLE);
    const byRev = sortReportRows(SAMPLE, "revenue", "desc", false);
    expect(byRev.map((r) => r.code)).toEqual(["R4", "R1", "R2", "R3"]);
    expect(JSON.stringify(SAMPLE)).toBe(before);
    expect(sortReportRows(SAMPLE, "start", "asc", false)[0].code).toBe("R1");
  });

  it("finance sort keys are canP-only; hidden keys fall back to original order for non-canP", () => {
    expect(isSortAllowed("profit", true)).toBe(true);
    expect(isSortAllowed("profit", false)).toBe(false);
    expect(isSortAllowed("ap", false)).toBe(false);
    expect(sortReportRows(SAMPLE, "profit", "desc", false).map((r) => r.code)).toEqual(["R1", "R2", "R3", "R4"]); // untouched order
    expect(sortReportRows(SAMPLE, "profit", "desc", true)[0].code).toBe("R4");
  });

  it("End date is sortable display-only data; Pax is not part of the model (deferred per D1-Q4b)", () => {
    const rows = [row({ code: "A", end_date: "2026-05-02" }), row({ code: "B", end_date: "2026-05-01" })];
    expect(sortReportRows(rows, "end", "asc", false)[0].code).toBe("B");
    expect(Object.keys(SAMPLE[0])).not.toContain("pax");
  });
});
