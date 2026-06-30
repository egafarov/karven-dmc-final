import { describe, it, expect } from "vitest";
import { countdown, balanceDue, attentionFlags, needsAttention, departingSoon, type CockpitRes } from "./cockpit";

const TODAY = "2026-06-30";
const R = (over: Partial<CockpitRes>): CockpitRes => ({
  status: "confirmed", startDate: "2026-08-01", endDate: "2026-08-06", optionReleaseDate: null,
  invoiceTotal: 0, paid: 0, hasInvoice: false, ...over,
});

describe("countdown", () => {
  it("days to start", () => expect(countdown("2026-07-10", TODAY)).toBe(10));
  it("negative once started", () => expect(countdown("2026-06-20", TODAY)).toBe(-10));
  it("null without date", () => expect(countdown(null, TODAY)).toBeNull());
});

describe("balanceDue", () => {
  it("invoice minus paid", () => expect(balanceDue(R({ invoiceTotal: 9100, paid: 3000 }))).toBe(6100));
  it("never negative", () => expect(balanceDue(R({ invoiceTotal: 100, paid: 200 }))).toBe(0));
});

describe("attentionFlags", () => {
  it("departs <7d is red", () => {
    const f = attentionFlags(R({ startDate: "2026-07-03" }), TODAY);
    expect(f.some((x) => x.level === "red" && x.text.includes("departs"))).toBe(true);
  });
  it("balance due within 30d", () => {
    const f = attentionFlags(R({ startDate: "2026-07-20", invoiceTotal: 9100, paid: 3000 }), TODAY);
    expect(f.some((x) => x.text.includes("balance"))).toBe(true);
  });
  it("confirmed without invoice <21d", () => {
    const f = attentionFlags(R({ status: "confirmed", startDate: "2026-07-10", hasInvoice: false }), TODAY);
    expect(f.some((x) => x.text === "no invoice raised")).toBe(true);
  });
  it("option awaiting confirmation <45d", () => {
    const f = attentionFlags(R({ status: "option", startDate: "2026-07-20" }), TODAY);
    expect(f.some((x) => x.text === "awaiting confirmation")).toBe(true);
  });
  it("option release overdue", () => {
    const f = attentionFlags(R({ status: "option", startDate: "2026-09-01", optionReleaseDate: "2026-06-20" }), TODAY);
    expect(f.some((x) => x.level === "red" && x.text.includes("release"))).toBe(true);
  });
  it("calm reservation has no flags", () => {
    expect(attentionFlags(R({ status: "confirmed", startDate: "2026-10-01", invoiceTotal: 5000, paid: 5000, hasInvoice: true }), TODAY)).toEqual([]);
  });
  it("completed reservation is quiet", () => {
    expect(needsAttention(R({ status: "completed", startDate: "2026-05-01", endDate: "2026-05-06" }), TODAY)).toBe(false);
  });
});

describe("departingSoon", () => {
  it("confirmed within 30d", () => expect(departingSoon(R({ status: "confirmed", startDate: "2026-07-10" }), TODAY)).toBe(true));
  it("not for cancelled", () => expect(departingSoon(R({ status: "cancelled", startDate: "2026-07-10" }), TODAY)).toBe(false));
  it("not when far out", () => expect(departingSoon(R({ status: "confirmed", startDate: "2026-09-10" }), TODAY)).toBe(false));
});
