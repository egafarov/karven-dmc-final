// RESERVATIONS LIST — the same two-clock hydration defect PR #92 fixed on reservation detail.
//
// `ReservationsClient` is a "use client" component, so a fresh load renders it TWICE: once on the
// server into the HTML, then again in the browser to hydrate. It called `operationalToday()` in its
// own body — asking TWO DIFFERENT MACHINES' CLOCKS what day it is in Baku. Every relative-day badge
// in the list ("in 9d", "started", "release overdue Nd") is derived from that value, so any
// disagreement between the two clocks is a React #418 hydration mismatch.
//
// This one had NOT been observed failing. That is the point: it is the identical shape to the
// detail screen, which failed deterministically on R-260723-FB4A, and it was clean only because the
// data in the list had not yet produced a differing string — not because it was safe. Review found
// it after PR #92 rather than a tester finding it after a customer did.
//
// FIX, same as PR #92: the server page already computes the value for its own hold-scope query, so
// it is passed down as a REQUIRED `today` prop and the client never recomputes it. The Baku rule of
// S3e-4 is untouched — only WHERE the day is computed changed, not WHICH day.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { operationalToday } from "../../lib/time/operationalDay";
import { countdown, attentionFlags, needsAttention, departingSoon, type CockpitRes } from "../../lib/reservation/cockpit";

const HERE = dirname(fileURLToPath(import.meta.url));
const UI = readFileSync(resolve(HERE, "ReservationsClient.tsx"), "utf8");
const PAGE = readFileSync(resolve(HERE, "page.tsx"), "utf8");
/** source with comments stripped — the scans must read CODE, not the prose explaining it. */
const code = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");

describe("the list client never asks its own clock what day it is", () => {
  const ui = code(UI);
  it("ReservationsClient computes no operational day of its own", () => {
    expect(ui, "no operational-day helper call").not.toContain("operationalToday(");
    expect(ui, "no wall clock by any other route").not.toMatch(/new Date\(\s*\)|Date\.now\(\)/);
  });
  it("it takes `today` from the server as a REQUIRED prop", () => {
    expect(ui).toContain("canSeeFinance, today }");
    expect(ui).toContain("today: string }) {");
    expect(ui, "an optional prop would silently restore the second clock").not.toMatch(/today\?\s*:/);
  });
  it("the server page computes it once and hands it down", () => {
    const pg = code(PAGE);
    expect(pg).toContain("const today = operationalToday();");
    expect(pg).toContain("today={today}");
  });
});

describe("list badge text is a pure function of (date, today)", () => {
  const TODAY = "2026-07-31";
  // `derivedRelease` is left UNDEFINED on purpose: that is the legacy stored-date clock, the
  // branch that emits the "⏰ release overdue Nd" text the list actually showed.
  const res = (over: Partial<CockpitRes> = {}): CockpitRes => ({
    status: "confirmed", startDate: "2026-08-09", endDate: "2026-08-12",
    optionReleaseDate: null, invoiceTotal: 0, paid: 0, hasInvoice: true,
    ...over,
  });

  it("departure countdown: same inputs, same number — no clock involved", () => {
    expect(countdown("2026-08-09", TODAY)).toBe(9);
    expect(countdown("2026-08-31", TODAY)).toBe(31);
    expect(countdown(null, TODAY)).toBeNull();
  });

  it("the countdown really does move by a day — so the assertions above are not vacuous", () => {
    // This is exactly the one-day shift a server/browser clock disagreement produced.
    expect(countdown("2026-08-09", "2026-08-01")).toBe(8);
    expect(countdown("2026-08-09", TODAY)).not.toBe(countdown("2026-08-09", "2026-08-01"));
  });

  it("a tour that has started reads as started on both sides of the render", () => {
    expect(countdown("2026-07-30", TODAY)).toBe(-1);
    expect(countdown("2026-07-31", TODAY)).toBe(0);
  });

  it("release-overdue and departing flags are deterministic for a fixed today", () => {
    const overdue = res({ status: "option", optionReleaseDate: "2026-07-30" });
    const a = attentionFlags(overdue, TODAY);
    const b = attentionFlags(overdue, TODAY);
    expect(JSON.stringify(a), "same inputs must give the same flags").toBe(JSON.stringify(b));
    expect(a.some((f) => f.text.includes("release overdue")), "an expired release must flag").toBe(true);
    expect(needsAttention(overdue, TODAY)).toBe(true);
  });

  it("departingSoon and the flags shift with `today`, which is why one shared value matters", () => {
    const soon = res({ startDate: "2026-08-05" });
    expect(departingSoon(soon, TODAY)).toBe(true);
    expect(departingSoon(soon, "2026-06-01"), "65 days out is not 'departing soon'").toBe(false);
    // <7 days is the red "departs in Nd" flag; 5 days out on TODAY, 35 days out earlier
    expect(attentionFlags(soon, TODAY).some((f) => f.text === "departs in 5d")).toBe(true);
    expect(attentionFlags(soon, "2026-06-01").some((f) => f.text.startsWith("departs in"))).toBe(false);
  });
});

describe("the operational day itself is machine-independent for a GIVEN instant", () => {
  it("same instant, same answer - the zone is named, not inherited from the host", () => {
    const instant = new Date("2026-07-31T21:30:00Z"); // 01:30 next day in Baku (UTC+4)
    const before = process.env.TZ;
    const answers: string[] = [];
    for (const tz of ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"]) {
      process.env.TZ = tz;
      answers.push(operationalToday(instant));
    }
    process.env.TZ = before;
    expect(new Set(answers).size, `one instant must give one day, got ${answers.join(", ")}`).toBe(1);
    expect(answers[0]).toBe("2026-08-01");
  });
});
