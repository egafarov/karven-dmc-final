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
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { operationalToday, OPERATIONAL_TIME_ZONE } from "../lib/time/operationalDay";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..");
/** Comments stripped - the scans must read CODE, never the prose that explains the rule. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const read = (f: string) => code(readFileSync(join(SRC, f), "utf8"));
/** Every non-test source file under app/**, server ones included. Mirrors the app-wide guard's
 *  walk so the two cannot drift on WHAT is scanned. */
const walkApp = (dir: string = join(SRC, "app"), out: string[] = []): string[] => {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walkApp(full, out);
    else if (/\.(tsx|ts)$/.test(entry) && !/\.test\./.test(entry)) out.push(full);
  }
  return out;
};
const relSrc = (f: string) => relative(SRC, f).replace(/\\/g, "/");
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

  it("the day comes from the named zone, not the host default", () => {
    // The invariant is that the day comes from the NAMED zone (OPERATIONAL_TIME_ZONE), never from
    // the host default. The loop below varies process.env.TZ as a belt-and-braces check, but it is
    // not the proof: whether a mid-process TZ change is re-read is platform-dependent, so a green
    // loop alone could mean "immune" or "the mutation did nothing". The assertion after it is the
    // real one - the answer must equal an independently built Asia/Baku formatter, which can only
    // hold if the zone is named rather than inherited.
    const before = process.env.TZ;
    const answers: string[] = [];
    for (const tz of ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"]) {
      process.env.TZ = tz;
      answers.push(operationalToday(INSTANT));
    }
    process.env.TZ = before;
    expect(new Set(answers).size, `got ${answers.join(", ")}`).toBe(1);
    // The real proof: identical to a formatter that names Asia/Baku explicitly.
    expect(answers[0]).toBe(
      new Intl.DateTimeFormat("en-CA", { timeZone: OPERATIONAL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(INSTANT),
    );
    expect(answers[0]).toBe("2026-08-02");
  });

  it("the zone is the operational one, named not guessed", () => {
    expect(OPERATIONAL_TIME_ZONE).toBe("Asia/Baku");
  });
});

describe("nothing outside the two screens moved", () => {
  it("no server day-clock offender remains anywhere in app/** - the debt is fully paid", () => {
    // This test used to NAME the money paths that still read a wall-clock day, and PACK-D
    // emptied that list - leaving a loop over nothing, which passes for the wrong reason. It now
    // asserts the PROPERTY the list was standing in for, over every file under app/** rather
    // than a fixed set of names.
    //
    // SCOPE, stated precisely: this local matcher covers the two spellings this sweep actually
    // removed - `toISOString().slice|substring|substr(0, 10)` and `getUTC<part>()`. It is NOT the
    // full spelling set. appDateDeterminismGuard's DAY_CLOCK covers five (adding split("T")[0],
    // the local get<part>() family, and toLocale(Date)String) and is the authority; the test
    // below documents this gap as an executable expectation so it cannot be mistaken for
    // coverage it does not have.
    const DAY = /new Date\(\s*\)\s*\.(?:toISOString\(\s*\)\s*\.(?:slice|substring|substr)\s*\(\s*0\s*,\s*10\s*\)|getUTC(?:FullYear|Month|Date|Day)\s*\()/;
    const files = walkApp();
    expect(files.length, "the scan is not vacuous").toBeGreaterThan(50);
    const offenders = files.filter((f) => DAY.test(code(readFileSync(f, "utf8")))).map(relSrc);
    expect(offenders, `still reading a wall-clock day: ${offenders.join(", ")}`).toEqual([]);
  });

  it("...and the matcher that proves it is real - it flags a day and permits an instant", () => {
    // Without this, the empty result above could mean "nothing is broken" OR "the regex broke".
    const DAY = /new Date\(\s*\)\s*\.(?:toISOString\(\s*\)\s*\.(?:slice|substring|substr)\s*\(\s*0\s*,\s*10\s*\)|getUTC(?:FullYear|Month|Date|Day)\s*\()/;
    expect(DAY.test("const t = new Date().toISOString().slice(0, 10);")).toBe(true);
    expect(DAY.test("const y = new Date().getUTCFullYear();")).toBe(true);
    expect(DAY.test("updated_at: new Date().toISOString()")).toBe(false);
    expect(DAY.test("new Date(r.created_at).getTime()")).toBe(false);
  });

  it("...and the spellings it does NOT cover are the shared guard's job, not silently missed", () => {
    // A documented gap, not an endorsement: these three ARE day clocks, and the app-wide
    // appDateDeterminismGuard flags them. Written as expectations so that if this local matcher
    // is ever widened, this test fails and whoever widened it deletes this block deliberately
    // instead of leaving prose that no longer matches the regex beside it.
    const DAY = /new Date\(\s*\)\s*\.(?:toISOString\(\s*\)\s*\.(?:slice|substring|substr)\s*\(\s*0\s*,\s*10\s*\)|getUTC(?:FullYear|Month|Date|Day)\s*\()/;
    expect(DAY.test('const d = new Date().toISOString().split("T")[0];'), "split(T) - guard covers it").toBe(false);
    expect(DAY.test("const y = new Date().getFullYear();"), "local get<part> - guard covers it").toBe(false);
    expect(DAY.test('new Date().toLocaleDateString("en-GB")'), "toLocaleDateString - guard covers it").toBe(false);
  });

  it("every former offender now takes the operational day, named one by one", () => {
    // Named individually so reverting any ONE of them fails here by name, not only inside the
    // anonymous sweep above.
    for (const f of [
      "app/reservations/costActions.ts",
      "app/reservations/paymentActions.ts",
      "app/reservations/segmentActions.ts",
      "app/reservations/serviceLineActions.ts",
      "app/quote/actions.ts",
      "app/reports/page.tsx",
      "app/invoices/actions.ts",
      "app/invoices/[id]/page.tsx",
      "app/quotations/page.tsx",
      "app/reservations/[id]/voucher/page.tsx",
    ]) expect(read(f), `${f} lost its operational day`).toContain("operationalToday");
  });

  it("a full instant is still a full instant - audit timestamps were not rewritten", () => {
    // The distinction the whole sweep rests on: an `updated_at` is a real point in time and UTC is
    // the correct way to record one. Only clocks narrowed to a DAY were in scope.
    expect(read("app/settings/actions.ts")).toContain("new Date().toISOString()");
    expect(read("app/partners/actions.ts")).toContain("new Date().toISOString()");
  });
});
