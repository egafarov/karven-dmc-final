import { describe, it, expect } from "vitest";
import { countdown, balanceDue, attentionFlags, needsAttention, departingSoon, cockpitPax, type CockpitRes } from "./cockpit";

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

describe("cockpitPax — reservations-list PAX (truth fallback, never snapshot tiers)", () => {
  const P = (over: Partial<Parameters<typeof cockpitPax>[0]> = {}) => cockpitPax({
    actual_pax: null, actual_foc: null, expected_pax: null, expected_foc: null, selected_tier_label: null, ...over,
  });
  it("uses ACTUAL over expected and selected tier", () => {
    const r = P({ actual_pax: 28, actual_foc: 1, expected_pax: 32, expected_foc: 2, selected_tier_label: "40+1 FOC" });
    expect(r.label).toBe("28+1 FOC");
    expect(r.known).toBe(true);
  });
  it("uses EXPECTED when actual is null", () => {
    expect(P({ expected_pax: 32, expected_foc: 2, selected_tier_label: "40+1 FOC" }).label).toBe("32+2 FOC (expected)");
  });
  it("uses SELECTED TIER when actual and expected are null", () => {
    expect(P({ selected_tier_label: "30+1 FOC" }).label).toBe("30+1 FOC (quoted)");
  });
  it("shows a not-selected placeholder when all truth fields are null", () => {
    const r = P();
    expect(r.label).toBe("—");
    expect(r.known).toBe(false);
  });
  it("never derives PAX from quote tiers — takes ONLY reservation truth, so tiers like 40/30/10 cannot leak in", () => {
    // cockpitPax has no snapshot parameter by design; an all-null reservation shows the
    // placeholder even when its source quotation offered tiers such as 40, 30 or 10 pax.
    expect(P().label).toBe("—");
    expect(P().known).toBe(false);
  });
});

describe("attentionFlags — S3e-4 deadline truth (derivedRelease supplied by the caller)", () => {
  it("legacy caller (derivedRelease undefined) keeps the stored-date clock and gets no truth flags", () => {
    const f = attentionFlags(R({ status: "option", startDate: "2026-09-01", optionReleaseDate: "2026-08-20" }), TODAY);
    expect(f.some((x) => x.text.includes("deadline"))).toBe(false);
  });
  it("unbacked stored deadline flags in the exact task wording", () => {
    const f = attentionFlags(R({ status: "option", startDate: "2026-09-01", optionReleaseDate: "2026-08-20", derivedRelease: null }), TODAY);
    expect(f).toContainEqual({ level: "amber", text: "No held rooms behind this deadline" });
  });
  it("stored ≠ binding minimum flags a mismatch and runs the clock on the earlier date", () => {
    const f = attentionFlags(R({ status: "option", startDate: "2026-09-01", optionReleaseDate: "2026-08-20", derivedRelease: "2026-06-25" }), TODAY);
    expect(f).toContainEqual({ level: "amber", text: "Stored deadline differs from held-room deadline" });
    expect(f.some((x) => x.level === "red" && x.text.includes("release overdue"))).toBe(true);
  });
  it("backed matching deadline far away: no deadline flags, no false amber", () => {
    const f = attentionFlags(R({ status: "option", startDate: "2026-09-01", optionReleaseDate: "2026-08-20", derivedRelease: "2026-08-20" }), TODAY);
    expect(f.filter((x) => x.text.includes("deadline") || x.text.includes("release"))).toEqual([]);
  });
  // S3e-4b, owner 2026-07-29 — DECISION REVERSED. This used to assert that a confirmed booking
  // stays quiet whatever its hold dates say. It no longer does: a confirmed group can still be
  // holding rooms against a live release date, and hiding that was the bug. What it must NOT do
  // is borrow the option vocabulary.
  it("CLOSED statuses stay quiet even with derivedRelease supplied", () => {
    for (const status of ["completed", "cancelled", "archived", "draft"]) {
      const c = attentionFlags(R({ status, startDate: "2026-10-01", optionReleaseDate: "2026-05-01", derivedRelease: "2026-05-01", invoiceTotal: 100, paid: 100, hasInvoice: true }), TODAY);
      expect(c.filter((x) => x.text.includes("release") || x.text.includes("deadline"))).toEqual([]);
    }
  });
  it("a confirmed booking with a live hold deadline speaks up — in the operational words", () => {
    const f = attentionFlags(R({ status: "confirmed", startDate: "2026-10-01", optionReleaseDate: "2026-05-01", derivedRelease: "2026-05-01", invoiceTotal: 100, paid: 100, hasInvoice: true }), TODAY);
    expect(f).toContainEqual({ level: "red", text: "⏰ Hotel release overdue 60d" });
    for (const x of f) expect(x.text.toLowerCase()).not.toContain("option");
  });
});
