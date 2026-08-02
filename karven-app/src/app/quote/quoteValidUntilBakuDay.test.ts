// B0 - a NEW quotation's "Valid until" is counted from the BAKU operational day.
//
// THE DEFECT. QuoteClient seeded the field with
//     addDaysStr(new Date().toISOString().slice(0, 10), validityDays)
// inside a lazy useState initializer. That expression is the UTC calendar day, and the
// initializer runs during RENDER - on the server and again in the browser - with its result
// rendered straight into <input type="date" value={validUntil}>. Between 00:00 and 04:00 in
// Baku (20:00-24:00 UTC the day before) the UTC day is still YESTERDAY, so a brand-new
// quotation was pre-filled one day SHORT of the tenant's validity window, and unless the
// operator noticed, that short date was what got saved on the offer.
//
// THE FIX. Count from `props.today` - the Baku operational day the server already computes for
// this request (PR #95 added the prop). ONLY the starting day changed. The window is untouched:
// still today + validityDays, floor'd, minimum 1, tenant default 30.
//
// NOT in scope, still deferred: `savedAt`, stamped inside the SAVE handlers. That is a real UTC
// instant written into the quote snapshot - document semantics, a product decision, and not a
// hydration bug, because it never renders.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { addDaysStr } from "../../lib/quote/build";
import { operationalToday } from "../../lib/time/operationalDay";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT = readFileSync(resolve(HERE, "QuoteClient.tsx"), "utf8");
/** Line comments FIRST, then block comments - see the long note in appDateDeterminismGuard.
 *  This file contains a line comment whose path ends in the two characters that open a block,
 *  and stripping blocks first made it swallow ~340 lines of live code. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const clientCode = code(CLIENT);

/** The seed EXACTLY as the component computes it, so this file cannot drift from the code.
 *  The assertion below proves the expression is really the one in QuoteClient. */
const seed = (today: string, validityDaysDefault?: number) =>
  addDaysStr(today, Math.max(1, Math.floor(validityDaysDefault ?? 30)));

describe("the seed in this test is the seed in the component", () => {
  it("QuoteClient uses addDaysStr(props.today, ...) with the same window expression", () => {
    expect(clientCode).toContain('loaded && !isConstructor ? "" : addDaysStr(props.today,');
    expect(clientCode).toContain("Math.max(1, Math.floor(props.validityDaysDefault ?? 30))");
  });

  it("no clock feeds the validity seed any more", () => {
    expect(clientCode, "the UTC-day expression is gone").not.toMatch(/addDaysStr\(\s*new Date\(\s*\)/);
    expect(clientCode, "and nothing else near validUntil reads one").not.toMatch(/validUntil[\s\S]{0,80}new Date\(\s*\)/);
  });

  it("what remains in this file is savedAt, inside the save handlers", () => {
    const clocks = clientCode.split(/\r?\n/).filter((l) => /new Date\(\s*\)|Date\.now\s*\(/.test(l));
    expect(clocks.length, "savedAt is expected to still be here - B0 does not touch it").toBeGreaterThan(0);
    for (const l of clocks) expect(l, `clock outside savedAt: ${l.trim()}`).toMatch(/savedAt|new Date\(\).toISOString\(\),?$/);
  });
});

describe("the default is counted from the Baku operational day", () => {
  it("30 days from the Baku day, for a plain new quotation", () => {
    expect(seed("2026-08-02")).toBe("2026-09-01");
    expect(seed("2026-08-02", 30)).toBe("2026-09-01");
  });

  it("the tenant's number is what counts the days", () => {
    expect(seed("2026-08-02", 7)).toBe("2026-08-09");
    expect(seed("2026-08-02", 21)).toBe("2026-08-23");
    expect(seed("2026-08-02", 45)).toBe("2026-09-16");
    expect(seed("2026-08-02", 120)).toBe("2026-11-30");
  });

  it("the window is EXACTLY validityDays long - the duration semantics did not change", () => {
    const days = (a: string, b: string) =>
      Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);
    for (const n of [1, 7, 21, 30, 45, 120]) expect(days("2026-08-02", seed("2026-08-02", n))).toBe(n);
  });

  it("floor and the minimum of 1 behave exactly as before", () => {
    expect(seed("2026-08-02", 0), "0 clamps to 1").toBe("2026-08-03");
    expect(seed("2026-08-02", -5), "negative clamps to 1").toBe("2026-08-03");
    expect(seed("2026-08-02", 7.9), "fractional floors to 7").toBe("2026-08-09");
    expect(seed("2026-08-02", undefined), "missing falls back to 30").toBe("2026-09-01");
  });

  it("it crosses month and year ends by calendar arithmetic, not by clock", () => {
    expect(seed("2026-12-20", 30)).toBe("2027-01-19");
    expect(seed("2028-02-01", 30), "leap February").toBe("2028-03-02");
  });
});

describe("the Baku/UTC split window - the bug, reproduced as data", () => {
  // 21:30 UTC on 01 Aug is 01:30 on 02 Aug in Baku. The operator is working on the 2nd; the
  // UTC calendar still says the 1st. This is the whole window in which the defect fired.
  const INSTANT = new Date("2026-08-01T21:30:00Z");
  const bakuDay = operationalToday(INSTANT);
  const utcDay = INSTANT.toISOString().slice(0, 10);

  it("the two days really do differ at that instant", () => {
    expect(bakuDay).toBe("2026-08-02");
    expect(utcDay).toBe("2026-08-01");
    expect(bakuDay).not.toBe(utcDay);
  });

  it("counting from Baku gives the operator the full window", () => {
    expect(seed(bakuDay, 30)).toBe("2026-09-01");
  });

  it("counting from the UTC day was one day SHORT - that was the defect", () => {
    expect(seed(utcDay, 30)).toBe("2026-08-31");
    expect(seed(utcDay, 30)).not.toBe(seed(bakuDay, 30));
  });

  it("outside the window the two agree, which is why this went unnoticed for so long", () => {
    const midday = new Date("2026-08-02T09:56:00Z"); // 13:56 in Baku, same calendar day
    expect(operationalToday(midday)).toBe(midday.toISOString().slice(0, 10));
    expect(seed(operationalToday(midday), 30)).toBe(seed(midday.toISOString().slice(0, 10), 30));
  });

  it("the boundary is 20:00 UTC, and it is sharp", () => {
    expect(operationalToday(new Date("2026-08-01T19:59:00Z"))).toBe("2026-08-01");
    expect(operationalToday(new Date("2026-08-01T20:01:00Z"))).toBe("2026-08-02");
    expect(seed(operationalToday(new Date("2026-08-01T19:59:00Z")), 30)).toBe("2026-08-31");
    expect(seed(operationalToday(new Date("2026-08-01T20:01:00Z")), 30)).toBe("2026-09-01");
  });

  it("the Baku day is the same on every host, so server and browser seed identically", () => {
    const before = process.env.TZ;
    const answers: string[] = [];
    for (const tz of ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"]) {
      process.env.TZ = tz;
      answers.push(seed(operationalToday(INSTANT), 30));
    }
    process.env.TZ = before;
    expect(new Set(answers).size, `one instant must give one seed, got ${answers.join(", ")}`).toBe(1);
    expect(answers[0]).toBe("2026-09-01");
  });
});
