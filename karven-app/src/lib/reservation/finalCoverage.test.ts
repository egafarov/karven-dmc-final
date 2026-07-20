// S4c / LEG-014 + LEG-025 — pure coverage-summary tests (flat, status-only, no supplier/cost leak).
import { describe, it, expect } from "vitest";
import { coverageSummary, COVERAGE_CATEGORIES, type AssignmentLite, type CategoryStateLite } from "./finalCoverage";

const A = (category: string, status: string): AssignmentLite => ({ category, status });
const S = (category: string, status: string): CategoryStateLite => ({ category, status });
const byCat = (rows: ReturnType<typeof coverageSummary>, cat: string) => rows.find((r) => r.category === cat)!;

describe("coverageSummary — shape & order", () => {
  it("returns exactly one entry per category in fixed order", () => {
    expect(coverageSummary([], []).map((r) => r.category)).toEqual([...COVERAGE_CATEGORIES]);
  });
  it("empty inputs => every category is Not set with zero counts", () => {
    for (const r of coverageSummary([], [])) {
      expect(r.status).toBe("none");
      expect(r.statusLabel).toBe("Not set");
      expect(r.confirmed).toBe(0);
      expect(r.total).toBe(0);
    }
  });
});

describe("coverageSummary — status derivation", () => {
  it("all active confirmed => Confirmed", () => {
    const r = byCat(coverageSummary([], [A("guide", "confirmed"), A("guide", "confirmed")]), "guide");
    expect(r.status).toBe("confirmed");
    expect([r.confirmed, r.total]).toEqual([2, 2]);
  });
  it("some confirmed + some assigned => Partly confirmed", () => {
    const r = byCat(coverageSummary([], [A("transport", "confirmed"), A("transport", "assigned")]), "transport");
    expect(r.status).toBe("partial");
    expect([r.confirmed, r.total]).toEqual([1, 2]);
  });
  it("only assigned, none confirmed => Pending", () => {
    const r = byCat(coverageSummary([], [A("restaurant", "assigned")]), "restaurant");
    expect(r.status).toBe("pending");
    expect([r.confirmed, r.total]).toEqual([0, 1]);
  });
  it("cancelled assignments are excluded from the counts", () => {
    const r = byCat(coverageSummary([], [A("hotel", "confirmed"), A("hotel", "cancelled")]), "hotel");
    expect(r.status).toBe("confirmed");
    expect([r.confirmed, r.total]).toEqual([1, 1]);
  });
  it("category-state 'na' => Not applicable (a not-needed service is not shown as missing)", () => {
    const r = byCat(coverageSummary([S("guide", "na")], []), "guide");
    expect(r.status).toBe("na");
    expect(r.statusLabel).toBe("Not applicable");
  });
  it("categories do not bleed across each other", () => {
    const rows = coverageSummary([], [A("guide", "confirmed")]);
    expect(byCat(rows, "guide").total).toBe(1);
    expect(byCat(rows, "transport").total).toBe(0);
    expect(byCat(rows, "restaurant").total).toBe(0);
    expect(byCat(rows, "hotel").total).toBe(0);
  });
  it("only-cancelled assignments => Not set (nothing active)", () => {
    const r = byCat(coverageSummary([], [A("hotel", "cancelled"), A("hotel", "cancelled")]), "hotel");
    expect(r.status).toBe("none");
    expect([r.confirmed, r.total]).toEqual([0, 0]);
  });
  it("a non-coverage category in the input is ignored (exactly 4 entries, no bleed)", () => {
    const rows = coverageSummary([S("landmark", "complete")], [A("landmark", "confirmed")]);
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.category)).toEqual([...COVERAGE_CATEGORIES]);
  });
  it("category-state 'complete' does NOT force Confirmed — status follows the confirmed-assignment count", () => {
    const r = byCat(coverageSummary([S("guide", "complete")], [A("guide", "assigned")]), "guide");
    expect(r.status).toBe("pending"); // 0 confirmed of 1 active
  });
});

describe("coverageSummary — financial separation (no supplier/cost leak)", () => {
  it("each entry exposes ONLY status + counts — no supplier/id/cost/name/currency field", () => {
    const rows = coverageSummary([S("transport", "in_progress")], [A("transport", "confirmed"), A("guide", "assigned")]);
    for (const r of rows) {
      expect(Object.keys(r).sort()).toEqual(["category", "confirmed", "label", "status", "statusLabel", "total"]);
    }
  });
  it("transport coverage carries status only, never a supplier/cost token (LEG-025)", () => {
    const t = byCat(coverageSummary([], [A("transport", "confirmed")]), "transport");
    expect(JSON.stringify(t)).not.toMatch(/supplier|cost|price|currency|company|_id/i);
    expect(t.statusLabel).toBe("Confirmed");
  });
});
