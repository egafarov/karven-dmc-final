// A-006 — the day-count rule, and the refusal that replaced a silent guess.
//
// The alpha defect in one line: a direct reservation has no `snapshot.stays`, the nights summed
// to 0, and `Math.max(1, 0 + 1)` handed back a confident "1" for a booking of any length. These
// tests hold three things at once — the old arithmetic is unchanged, the new second source is
// only ever a FALLBACK, and "I cannot tell" is now distinguishable from "one day".
import { describe, it, expect } from "vitest";
import { dayPlanDayCount } from "./dayPlanSpan";

const S = "2026-09-10";

describe("stays win whenever they yield nights - the quotation path is byte-for-byte unchanged", () => {
  it("nights + 1, exactly as before", () => {
    expect(dayPlanDayCount(1, S, null)).toBe(2);
    expect(dayPlanDayCount(2, S, null)).toBe(3);
    expect(dayPlanDayCount(3, S, null)).toBe(4);
    expect(dayPlanDayCount(9, S, null)).toBe(10);
  });

  it("...and they still win even when a usable end date is present and DISAGREES", () => {
    // This is the guarantee that keeps the change a fallback rather than a replacement: a
    // quotation-derived reservation whose stays disagree with its date columns keeps the
    // stay-derived plan it has today. Deciding which of the two is right is not this slice's job.
    expect(dayPlanDayCount(5, S, "2026-09-12"), "stays say 6 days, the dates say 3").toBe(6);
    expect(dayPlanDayCount(1, S, "2026-12-31")).toBe(2);
  });

  it("a fractional or noisy night count is floored, never rounded up into an extra day", () => {
    expect(dayPlanDayCount(2.9, S, null)).toBe(3);
    expect(dayPlanDayCount(2.1, S, null)).toBe(3);
  });
});

describe("no stays -> the booking's own dates, which is the alpha bug", () => {
  it("THE ALPHA CASE: 10-12 Sep 2026, 2 pax, no stays -> 3 days, not 1", () => {
    expect(dayPlanDayCount(0, "2026-09-10", "2026-09-12")).toBe(3);
  });

  it("the span is inclusive, so it already IS the calendar-day count", () => {
    expect(dayPlanDayCount(0, "2026-09-10", "2026-09-10"), "a genuine single-day trip").toBe(1);
    expect(dayPlanDayCount(0, "2026-09-10", "2026-09-11")).toBe(2);
    expect(dayPlanDayCount(0, "2026-09-10", "2026-09-17")).toBe(8);
  });

  it("it agrees with the stays branch wherever both can answer", () => {
    // nights + 1 and an inclusive span are the same number said two ways. If these ever diverge,
    // the module has grown two different definitions of a day and one of them is on a voucher.
    for (const nights of [1, 2, 3, 7, 30]) {
      const end = new Date(Date.UTC(2026, 8, 10 + nights)).toISOString().slice(0, 10);
      expect(dayPlanDayCount(0, "2026-09-10", end), `${nights} nights`).toBe(dayPlanDayCount(nights, "2026-09-10", null));
    }
  });

  it("crosses month and year boundaries", () => {
    expect(dayPlanDayCount(0, "2026-12-30", "2027-01-02")).toBe(4);
    expect(dayPlanDayCount(0, "2026-02-27", "2026-03-01"), "leap-year February").toBe(3);
  });
});

describe("neither source can say -> null, and null is NOT one", () => {
  it("a missing end date refuses rather than inventing a one-day trip", () => {
    expect(dayPlanDayCount(0, S, null)).toBeNull();
    expect(dayPlanDayCount(0, S, undefined)).toBeNull();
    expect(dayPlanDayCount(0, S, "")).toBeNull();
  });

  it("a malformed or impossible end date refuses", () => {
    for (const bad of ["garbage", "2026-13-40", "2026-02-30", "0000-00-00", "10/09/2026", "2026/09/12", "2026-9-12", " 2026-09-12 ", "2026-09-12T00:00:00Z"]) {
      expect(dayPlanDayCount(0, S, bad), bad).toBeNull();
    }
  });

  it("a non-string end date refuses - a Date object or a number is not a stored column value", () => {
    for (const bad of [20260912, {}, [], new Date("2026-09-12"), true, NaN]) {
      expect(dayPlanDayCount(0, S, bad as unknown), String(bad)).toBeNull();
    }
  });

  it("an end date BEFORE the start refuses - it must never produce a negative or zero span", () => {
    expect(dayPlanDayCount(0, "2026-09-12", "2026-09-10")).toBeNull();
    expect(dayPlanDayCount(0, "2026-09-12", "2025-01-01")).toBeNull();
  });

  it("a zero / negative / junk night count falls through to the dates rather than short-circuiting", () => {
    expect(dayPlanDayCount(0, "2026-09-10", "2026-09-12")).toBe(3);
    expect(dayPlanDayCount(-4, "2026-09-10", "2026-09-12"), "a negative count is not an answer").toBe(3);
    expect(dayPlanDayCount(NaN, "2026-09-10", "2026-09-12")).toBe(3);
    expect(dayPlanDayCount(Infinity, "2026-09-10", "2026-09-12"), "not finite, so not an answer").toBe(3);
    expect(dayPlanDayCount(-4, "2026-09-10", null), "...and with no dates either, it refuses").toBeNull();
  });

  it("THE POINT: a refusal and a real one-day trip are different values", () => {
    // The old code could not tell these apart — both were 1 — and that is precisely why the
    // defect was invisible on screen for as long as it was.
    expect(dayPlanDayCount(0, "2026-09-10", "2026-09-10")).toBe(1);
    expect(dayPlanDayCount(0, "2026-09-10", null)).toBeNull();
    expect(dayPlanDayCount(0, "2026-09-10", "2026-09-10")).not.toBe(dayPlanDayCount(0, "2026-09-10", null));
  });
});

describe("it never throws, whatever it is handed", () => {
  it("junk in every position is an answer or a null, never an exception", () => {
    const junk: unknown[] = [null, undefined, "", "x", 0, -1, NaN, {}, [], true];
    for (const n of junk) for (const e of junk) {
      expect(() => dayPlanDayCount(n as number, "2026-09-10", e), `${String(n)} / ${String(e)}`).not.toThrow();
    }
  });

  it("and it never returns a count below 1", () => {
    const junk: unknown[] = [null, undefined, "", "x", 0, -1, NaN, {}, [], true, "2026-09-01"];
    for (const n of junk) for (const e of junk) {
      const out = dayPlanDayCount(n as number, "2026-09-10", e);
      if (out !== null) expect(out, `${String(n)} / ${String(e)}`).toBeGreaterThanOrEqual(1);
    }
  });
});
