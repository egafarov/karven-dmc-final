import { describe, it, expect } from "vitest";
import { lineAmount, invoiceTotal, buildDefaultInvoiceLines, buildDirectInvoiceLines, makeInvoiceNumber } from "./lines";
import { lineTotal } from "../reservation/directUi";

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

describe("buildDirectInvoiceLines — direct reservations (PR-3)", () => {
  const active = { name: "TEST PR47 Hotel service (smoke)", service_date: "2026-08-10", status: "active", sell_basis: "pp", sell_qty: 4, sell_unit_price: 30 };
  const cancelled = { name: "TEST PR47 City tour (to cancel)", service_date: null, status: "cancelled", sell_basis: "total", sell_qty: 1, sell_unit_price: 50 };

  it("maps ACTIVE sell lines verbatim (pp → qty × unit); known prod scenario R-260723-FB4A", () => {
    const lines = buildDirectInvoiceLines([active, cancelled], "TEST PR47 DIRECT UI — smoke");
    expect(lines).toHaveLength(1); // cancelled excluded
    expect(lines[0]).toEqual({ description: "TEST PR47 Hotel service (smoke) — 10 Aug 2026", qty: 4, unitPrice: 30 });
    expect(invoiceTotal(lines)).toBe(120); // equals the Services panel's active Total sale
  });
  it("'total' basis forces qty 1 regardless of the stored qty", () => {
    const l = buildDirectInvoiceLines([{ ...active, sell_basis: "total", sell_qty: 99, sell_unit_price: 500, service_date: null }]);
    expect(l).toEqual([{ description: "TEST PR47 Hotel service (smoke)", qty: 1, unitPrice: 500 }]);
    expect(invoiceTotal(l)).toBe(500);
  });
  it("no active lines → single editable zero line with the reservation title", () => {
    expect(buildDirectInvoiceLines([cancelled], "MICE — Acme")).toEqual([{ description: "MICE — Acme", qty: 1, unitPrice: 0 }]);
    expect(buildDirectInvoiceLines([])).toEqual([{ description: "Tour package", qty: 1, unitPrice: 0 }]);
  });
  it("garbage numbers never NaN the invoice", () => {
    const l = buildDirectInvoiceLines([{ ...active, sell_qty: Number.NaN, sell_unit_price: Number.NaN }]);
    expect(invoiceTotal(l)).toBe(0);
  });
  it("zero-sell (pure internal cost) lines never pre-load the invoice", () => {
    expect(buildDirectInvoiceLines([{ ...active, sell_unit_price: 0 }], "MICE — Acme"))
      .toEqual([{ description: "MICE — Acme", qty: 1, unitPrice: 0 }]);
  });
  it("cent parity: every built line equals the Services panel's lineTotal", () => {
    const sample = [
      { ...active, sell_qty: 3, sell_unit_price: 33.335 },
      { ...active, sell_basis: "total", sell_qty: 9, sell_unit_price: 149.999, service_date: null },
    ];
    const built = buildDirectInvoiceLines(sample);
    expect(built.map(lineAmount)).toEqual(sample.map((l) => lineTotal(l.sell_basis, Number(l.sell_qty), Number(l.sell_unit_price))));
  });
});
