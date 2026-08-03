// SWEEP C - THE SERVER'S OPERATIONAL DAY.
//
// PRs #92/#93/#94/#97 closed the TWO-CLOCK defect: a "use client" body renders on the server and
// again in the browser, so a clock read during render is read from two machines. That work made
// the app-wide guard scan `"use client"` files - and only those. Server components and server
// actions render once, so they cannot mismatch, and were never looked at.
//
// They were never immune to the OTHER half of S3e-4 though: reading the wrong DAY. Two of them
// were user-visible and carry no money:
//
//   app/quotations/page.tsx          the day handed to the quotations list
//   app/reservations/[id]/voucher/   the "Date of issue" printed on the voucher
//
// Both computed the UTC day. Between 00:00 and 04:00 Baku that is yesterday - so the quotations
// screen showed expired offers as live and overdue follow-ups as on-time, and a voucher printed at
// 02:00 and handed to a hotel was dated the previous day.
//
// Neither had a hydration seam, and this slice does not create one: the shape was already right,
// only the clock was wrong.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { operationalToday, OPERATIONAL_TIME_ZONE } from "../lib/time/operationalDay";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..");
/** Comments stripped - the scans must read CODE, never the prose that explains the rule. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const read = (f: string) => code(readFileSync(join(SRC, f), "utf8"));
const QUOTATIONS = () => read("app/quotations/page.tsx");
const VOUCHER = () => read("app/reservations/[id]/voucher/page.tsx");

describe("the quotations list takes the Baku day from the server", () => {
  it("the UTC day source is gone and the shared helper is used", () => {
    const s = QUOTATIONS();
    expect(s).toContain("const today = operationalToday();");
    expect(s, "the UTC day expression").not.toContain("new Date().toISOString().slice(0, 10)");
    expect(s, "no bare wall clock at all").not.toMatch(/new Date\(\s*\)/);
    expect(s, "imported, not re-implemented").toContain('from "@/lib/time/operationalDay"');
  });

  it("the day is still computed ONCE on the server and handed to the client list", () => {
    // This was already the right shape - a server component computing the day and passing it down.
    // The slice changed the clock, not the architecture, and this pins that it stayed that way.
    const s = QUOTATIONS();
    expect(s).toContain("<QuotationsClient rows={rows} today={today} />");
    expect((s.match(/operationalToday\(\)/g) ?? []).length, "once per request").toBe(1);
    expect(s, "the page is not a client component, so there is no second render").not.toMatch(/^\s*["']use client["']/);
  });
});

describe("the voucher's date of issue takes the Baku day too", () => {
  it("the UTC day source is gone", () => {
    const s = VOUCHER();
    expect(s).toContain("{fmtDate(operationalToday())}");
    expect(s, "the UTC day expression").not.toContain("new Date().toISOString().slice(0, 10)");
    expect(s, "no bare wall clock at all").not.toMatch(/new Date\(\s*\)/);
  });

  it("fmtDate is UNTOUCHED, and still pins its time zone explicitly", () => {
    // The formatter was never the defect - only the day fed into it. fmtDate renders a bare
    // YYYY-MM-DD as UTC midnight, which is how every other date on this document is rendered, so
    // the issue date now travels the identical path as the travel dates instead of a parallel one.
    // If the timeZone pin were ever dropped, the printed date would follow the SERVER's host zone
    // and the same voucher could print two different dates on two machines.
    const s = VOUCHER();
    expect(s).toContain('new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })');
    expect(s, "parsing a stored day string is still allowed - the ban is on reading the CLOCK").toContain('new Date(s + "T00:00:00Z")');
  });

  it("the travel dates and the issue date go through the same formatter", () => {
    const s = VOUCHER();
    expect(s).toContain("{fmtDate(r.start_date)}");
    expect(s).toContain("{fmtDate(operationalToday())}");
  });
});

describe("the split window - why this is worth a PR at all", () => {
  // 21:30 UTC on 01 Aug is 01:30 on 02 Aug in Baku: the four-hour band, every night, in which the
  // two answers disagree. Outside it they agree, so the change is four hours - not a new rule.
  const INSTANT = new Date("2026-08-01T21:30:00Z");
  const utcDay = (d: Date) => d.toISOString().slice(0, 10);

  it("at 01:30 Baku the two day sources really do differ", () => {
    expect(operationalToday(INSTANT), "Baku has turned the page").toBe("2026-08-02");
    expect(utcDay(INSTANT), "the old source had not").toBe("2026-08-01");
    expect(operationalToday(INSTANT)).not.toBe(utcDay(INSTANT));
  });

  it("a quotation that expired yesterday now reads expired, not live", () => {
    // The comparison the quotations screen makes, reduced to its essence.
    const validUntil = "2026-08-01";
    expect(validUntil < operationalToday(INSTANT), "Baku: expired").toBe(true);
    expect(validUntil < utcDay(INSTANT), "the stale answer this slice removes").toBe(false);
  });

  it("a voucher printed in that band is dated today, not yesterday", () => {
    expect(operationalToday(INSTANT)).toBe("2026-08-02");
    expect(utcDay(INSTANT)).toBe("2026-08-01");
  });

  it("outside the band both sources agree - the change is four hours, not a new rule", () => {
    for (const iso of ["2026-08-01T09:00:00Z", "2026-08-01T19:59:00Z", "2026-12-15T06:00:00Z"]) {
      const d = new Date(iso);
      expect(operationalToday(d), iso).toBe(utcDay(d));
    }
  });

  it("one instant gives one day whatever machine asks", () => {
    const before = process.env.TZ;
    const answers: string[] = [];
    for (const tz of ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"]) {
      process.env.TZ = tz;
      answers.push(operationalToday(INSTANT));
    }
    process.env.TZ = before;
    expect(new Set(answers).size, `got ${answers.join(", ")}`).toBe(1);
    expect(answers[0]).toBe("2026-08-02");
  });

  it("the zone is the operational one, named not guessed", () => {
    expect(OPERATIONAL_TIME_ZONE).toBe("Asia/Baku");
  });
});

describe("nothing outside the two screens moved", () => {
  it("the money and write paths named as deferred are untouched by this slice", () => {
    // dayActions.ts USED to be on this list. It was the one deferred entry that was not a money
    // path - it invented a start date on a write path - and the owner has since chosen refusal
    // over substitution, so it is fixed and gone from here. See dayActionsStartDateRefusal.test.ts.
    // quote/actions.ts has also left: PACK-C moved sent_at to the Baku day. Covered by
    // quoteActionsSentAtBakuDay.test.ts. The four reservation money actions are all that remain.
    // reports/page.tsx has also left: PACK-B moved its DEFAULT filter window to the Baku year.
    // It is covered by reportsDefaultFilterBakuDay.test.ts now.
    // invoices/actions.ts and invoices/[id]/page.tsx USED to be here. The owner has since said
    // yes to fixing money/business DAY fields, so PACK-A moved both to the operational day; they
    // are covered by invoiceDateBakuDay.test.ts now. What remains below is still deferred.
    // Each of these still reads a wall-clock day on purpose - recorded in the app-wide guard's
    // KNOWN_DEFERRED_SERVER list with its reason. Asserted here so that if a future edit "helpfully"
    // sweeps one of them in, it fails in this slice's own tests too and not only in the guard.
    for (const f of [
      "app/reservations/paymentActions.ts",
      "app/reservations/costActions.ts",
      "app/reservations/segmentActions.ts",
      "app/reservations/serviceLineActions.ts",
    ]) {
      expect(read(f), `${f} was changed by a sweep that must not touch it`).not.toContain("operationalToday");
    }
  });

  it("a full instant is still a full instant - audit timestamps were not rewritten", () => {
    // The distinction the whole sweep rests on: an `updated_at` is a real point in time and UTC is
    // the correct way to record one. Only clocks narrowed to a DAY were in scope.
    expect(read("app/settings/actions.ts")).toContain("new Date().toISOString()");
    expect(read("app/partners/actions.ts")).toContain("new Date().toISOString()");
  });
});
