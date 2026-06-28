import { describe, it, expect } from "vitest";
import { lineAmount, invoiceTotal, buildDefaultInvoiceLines, makeInvoiceNumber } from "./lines";

describe("invoice line math", () => {
  it("lineAmount = qty × unitPrice, rounded to cents", () => {
    expect(lineAmount({ description: "x", qty: 40, unitPrice: 658 })).toBe(26320);
    expect(lineAmount({ description: "x", qty: 3, unitPrice: 99.99 })).toBe(299.97);
  });
  it("invoiceTotal sums line amounts", () => {
    expect(invoiceTotal([
      { description: "a", qty: 2, unitPrice: 100 },
      { description: "b", qty: 1, unitPrice: 49.5 },
    ])).toBe(249.5);
  });
  it("handles empty/garbage", () => {
    expect(invoiceTotal([])).toBe(0);
    expect(lineAmount({ description: "x", qty: NaN, unitPrice: 10 })).toBe(0);
  });
});

describe("buildDefaultInvoiceLines", () => {
  it("uses the largest pax tier as a per-person line", () => {
    const snap = { results: [{ pax: 10, sell: 720 }, { pax: 40, sell: 658 }, { pax: 30, sell: 690 }] };
    const lines = buildDefaultInvoiceLines(snap, "Wonders of the Caucasus");
    expect(lines).toHaveLength(1);
    expect(lines[0].qty).toBe(40);
    expect(lines[0].unitPrice).toBe(658);
    expect(lines[0].description).toContain("from 40 pax");
    expect(invoiceTotal(lines)).toBe(26320);
  });
  it("falls back to a single zero line when no results", () => {
    expect(buildDefaultInvoiceLines(null)).toEqual([{ description: "Tour package", qty: 1, unitPrice: 0 }]);
  });
});

describe("makeInvoiceNumber", () => {
  it("formats INV-YYMMDD-XXXX", () => {
    expect(makeInvoiceNumber(new Date("2026-06-28T00:00:00Z"), () => 0.5)).toMatch(/^INV-260628-[0-9A-F]{4}$/);
  });
});
