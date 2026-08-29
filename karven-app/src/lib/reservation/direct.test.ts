// Direct reservations — pure helper tests (PR-1).
import { describe, it, expect } from "vitest";
import {
  isDirectReservation, lineSellTotal, serviceLinesRevenueUSD,
  serviceCategoryToCostCategory, SERVICE_LINE_CATEGORIES,
} from "./direct";

describe("isDirectReservation — single source of the v1 rule (quotation_id IS NULL)", () => {
  it("true only for an explicit null quotation_id", () => {
    expect(isDirectReservation({ quotation_id: null })).toBe(true);
  });
  it("false for a quote-based reservation", () => {
    expect(isDirectReservation({ quotation_id: "3f0e0a54-0000-0000-0000-000000000001" })).toBe(false);
  });
  it("fail-safe: undefined (column not selected) is NOT direct — falls back to the quote path", () => {
    expect(isDirectReservation({})).toBe(false);
    expect(isDirectReservation({ quotation_id: undefined })).toBe(false);
  });
  it("null/undefined reservation is not direct", () => {
    expect(isDirectReservation(null)).toBe(false);
    expect(isDirectReservation(undefined)).toBe(false);
  });
});

describe("lineSellTotal — qty × unit price, rounded to cents", () => {
  it("per-person math: 20 pax × 100 = 2000", () => {
    expect(lineSellTotal({ sell_qty: 20, sell_unit_price: 100 })).toBe(2000);
  });
  it("total basis: qty 1 × 1500 = 1500", () => {
    expect(lineSellTotal({ sell_qty: 1, sell_unit_price: 1500 })).toBe(1500);
  });
  it("rounds to cents (3 × 33.335 = 100.01)", () => {
    expect(lineSellTotal({ sell_qty: 3, sell_unit_price: 33.335 })).toBe(100.01);
  });
  it("null/garbage → 0", () => {
    expect(lineSellTotal({ sell_qty: null, sell_unit_price: null })).toBe(0);
  });
});

describe("serviceLinesRevenueUSD — Σ active sale lines at the frozen FX (round-then-sum)", () => {
  const fx = { USD: 1, EUR: 0.87, AZN: 1.7 };
  it("sums active USD lines", () => {
    const lines = [
      { sell_qty: 20, sell_unit_price: 100, status: "active" },  // 2000
      { sell_qty: 1, sell_unit_price: 500, status: "active" },   // 500
    ];
    expect(serviceLinesRevenueUSD(lines, "USD", fx)).toBe(2500);
  });
  it("EUR sale converts at units-per-USD (2000 EUR / 0.87 = 2298.85)", () => {
    expect(serviceLinesRevenueUSD([{ sell_qty: 20, sell_unit_price: 100, status: "active" }], "EUR", fx)).toBe(2298.85);
  });
  it("cancelled lines are excluded", () => {
    const lines = [
      { sell_qty: 1, sell_unit_price: 1000, status: "active" },
      { sell_qty: 1, sell_unit_price: 9999, status: "cancelled" },
    ];
    expect(serviceLinesRevenueUSD(lines, "USD", fx)).toBe(1000);
  });
  it("empty / null → 0", () => {
    expect(serviceLinesRevenueUSD([], "USD", fx)).toBe(0);
    expect(serviceLinesRevenueUSD(null, "USD", fx)).toBe(0);
    expect(serviceLinesRevenueUSD(undefined, "USD", fx)).toBe(0);
  });
  // MONEYCURR-04 — BOTH PINS INVERTED, and the originals are quoted here rather than deleted.
  // They read:
  //
  //   it("unknown sale currency tolerated as-USD (same tolerance as pl.ts costLineUSD)", …
  //     expect(serviceLinesRevenueUSD([…], "GBP", fx)).toBe(100);
  //   it("a zero/negative/NaN configured rate never divides … — falls back as-USD", …
  //     expect(serviceLinesRevenueUSD([…], "EUR", { USD: 1, EUR: 0 })).toBe(100);
  //
  // This file held the TENTH `?? 1` — spelled `rate = … : 1` rather than `?? 1`, which is why the
  // PR A inventory of nine missed it. Half of the second pin was right and is kept: a rate of 0 or
  // NaN must never divide, because Infinity revenue is worse than any wrong number. What was wrong
  // was the answer it fell back to. 100 GBP is not $100, and a sale whose currency has no rate has
  // no dollar value — it has no value we are entitled to state. REVTIER02 already taught every
  // consumer of this function to read `null` as "no figure, and no profit built on one", so the
  // refusal travels the whole way to the screen and the CSV without a new vocabulary.
  it("an unrateable sale currency yields NO revenue — not its face value in dollars", () => {
    expect(serviceLinesRevenueUSD([{ sell_qty: 1, sell_unit_price: 100, status: "active" }], "GBP", fx)).toBeNull();
  });
  it("a zero/negative/NaN rate still never divides — and no longer falls back to face value", () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const v = serviceLinesRevenueUSD([{ sell_qty: 1, sell_unit_price: 100, status: "active" }], "EUR", { USD: 1, EUR: bad });
      expect(v, String(bad)).toBeNull();
      expect(Number.isFinite(v as number), String(bad)).toBe(false); // never Infinity, as before
    }
  });
  it("round-then-sum: each line rounded to cents before summing (ALPHA-003 basis)", () => {
    // 3 lines of 10 EUR at 0.87 → each 11.49 (11.4942… rounded), sum 34.47 (not 34.48)
    const lines = Array.from({ length: 3 }, () => ({ sell_qty: 1, sell_unit_price: 10, status: "active" }));
    expect(serviceLinesRevenueUSD(lines, "EUR", fx)).toBe(34.47);
  });
});

describe("service category → cost category mapping (existing reservation_cost set untouched)", () => {
  it("core categories map to themselves", () => {
    for (const c of ["hotel", "transport", "guide", "restaurant", "entrance"]) {
      expect(serviceCategoryToCostCategory(c)).toBe(c);
    }
  });
  it("MICE categories map to 'other'", () => {
    for (const c of ["gala", "entertainment", "av_equipment", "decor", "photography", "permit", "other"]) {
      expect(serviceCategoryToCostCategory(c)).toBe("other");
    }
  });
  it("category list matches the 0073 CHECK set (12 categories)", () => {
    expect(SERVICE_LINE_CATEGORIES).toHaveLength(12);
    expect(SERVICE_LINE_CATEGORIES).toContain("gala");
    expect(SERVICE_LINE_CATEGORIES).toContain("av_equipment");
  });
});
