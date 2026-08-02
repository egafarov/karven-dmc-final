// APP-WIDE DATE/TIME DETERMINISM - Sweep A.
//
// Three production incidents taught this the hard way, all the same shape:
//   PR #92  reservation detail called operationalToday() in a "use client" body  -> two CLOCKS
//   PR #93  the reservations list did the same                                   -> two CLOCKS
//   PR #94  NotesActivity formatted a timestamp with no timeZone                 -> two ZONES
// A "use client" component renders TWICE for a fresh load - once on the server into the HTML,
// once in the browser to hydrate. Anything it reads from the machine (the wall clock, the host
// time zone) is therefore read from TWO DIFFERENT MACHINES, and any disagreement becomes a React
// #418 text hydration mismatch. Measured on production R-260723-FB4A; control R-260729-136D,
// which rendered no such string, was clean on the same build in the same minute.
//
// This guard generalises the rule to the whole app so the next one is caught in CI, not by an
// operator at 01:00 in Baku.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { operationalToday, OPERATIONAL_TIME_ZONE } from "../lib/time/operationalDay";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..");

/** Source with comments stripped - the scans must read CODE, never the prose explaining it.
 *  (A guard in this repo once failed by matching the comment that documented its own ban.) */
const code = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx|ts)$/.test(entry) && !/\.test\./.test(entry)) out.push(full);
  }
  return out;
}

const ALL = [join(SRC, "app"), join(SRC, "components")].flatMap((d) => walk(d));
const rel = (f: string) => relative(SRC, f).replace(/\\/g, "/");
const CLIENT = ALL.filter((f) => /^\s*["']use client["']/.test(readFileSync(f, "utf8")));

/** Every argument list passed to a date/time formatter, as raw text. Balanced-paren walk, so a
 *  multi-line option object is captured whole. */
function formatterCalls(src: string): string[] {
  const out: string[] = [];
  const re = /(?:toLocaleString|toLocaleDateString|toLocaleTimeString|Intl\.DateTimeFormat)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 1;
    let i = m.index + m[0].length;
    while (i < src.length && depth > 0) {
      if (src[i] === "(") depth++;
      else if (src[i] === ")") depth--;
      i++;
    }
    out.push(src.slice(m.index, i));
  }
  return out;
}

/** A call formats a DATE (not a number) when it asks for any calendar/clock field.
 *  Money - toLocaleString("en-US", { minimumFractionDigits: 2 }) - has no zone to disagree about
 *  and is deliberately out of scope. */
const DATE_FIELD = /\b(weekday|era|year|month|day|hour|minute|second|dayPeriod|dateStyle|timeStyle|timeZoneName)\s*:/;
const isDateFormat = (call: string) => DATE_FIELD.test(call) || /Intl\.DateTimeFormat/.test(call);

/**
 * Client files that STILL read a wall clock, each deliberately left for a later slice.
 * This list may only ever SHRINK. Adding to it must be a conscious edit of this test, with a
 * reason, reviewed like any other change - which is the point: the debt stays visible.
 *
 *  hotels/HotelsClient.tsx    render-scope UTC day feeding rate-status badges. The fix needs
 *  hotels/HotelsManager.tsx   `today` threaded through a NESTED sub-component too, so it is its
 *                             own slice rather than a wide diff here.
 *  invoices/[id]/InvoiceClient.tsx  the "paid on" default. MONEY-sensitive: same shape as the
 *                             supplier-payment default PR #92 changed, but it is an AP screen and
 *                             the owner's standing rule is to report money-sensitive hits, not
 *                             change them in a sweep.
 *  quote/QuoteClient.tsx      remaining hits are the validity-until default and `savedAt`, both of
 *  quote/multi/MultiQuoteClient.tsx  which land in the QUOTE SNAPSHOT - document semantics, which
 *                             this sweep is explicitly forbidden from touching.
 */
const KNOWN_DEFERRED = [
  "app/hotels/HotelsClient.tsx",
  "app/hotels/HotelsManager.tsx",
  "app/invoices/[id]/InvoiceClient.tsx",
  "app/quote/QuoteClient.tsx",
  "app/quote/multi/MultiQuoteClient.tsx",
];

describe("no client component formats a date without an explicit time zone", () => {
  // This rule is ABSOLUTE - no allow-list. After Sweep A there is not one exception left, and a
  // zone-less date formatter is the exact defect that produced the FB4A #418.
  it("every date/time formatter in every client component pins a timeZone", () => {
    const offenders: string[] = [];
    for (const f of CLIENT) {
      for (const call of formatterCalls(code(readFileSync(f, "utf8")))) {
        if (!isDateFormat(call)) continue;
        if (!call.includes("timeZone")) offenders.push(`${rel(f)} -> ${call.replace(/\s+/g, " ").slice(0, 100)}`);
      }
    }
    expect(offenders, `date formatting without an explicit timeZone:\n${offenders.join("\n")}`).toEqual([]);
  });

  it("money formatting is NOT swept up by that rule", () => {
    // Recorded so nobody 'fixes' a currency formatter by bolting a time zone onto it.
    const money = 'x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })';
    expect(isDateFormat(money)).toBe(false);
    const date = 'd.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })';
    expect(isDateFormat(date)).toBe(true);
  });

  it("the scan is not vacuous - it finds real client files and real date formatters", () => {
    expect(CLIENT.length).toBeGreaterThan(10);
    const dated = CLIENT.flatMap((f) => formatterCalls(code(readFileSync(f, "utf8")))).filter(isDateFormat);
    expect(dated.length, "no date formatter found at all - the rule above would pass trivially").toBeGreaterThan(0);
  });
});

describe("no client component reads the wall clock, except the documented backlog", () => {
  it("the offender set is exactly the known-deferred list - it may shrink, never grow", () => {
    const offenders = CLIENT.filter((f) => {
      const src = code(readFileSync(f, "utf8"));
      return /new Date\(\s*\)/.test(src) || /Date\.now\s*\(/.test(src) || /operationalToday\s*\(/.test(src);
    }).map(rel).sort();
    expect(offenders).toEqual([...KNOWN_DEFERRED].sort());
  });

  it("the screens fixed in #92/#93/#94 and in this sweep are NOT on that list", () => {
    for (const f of [
      "app/reservations/ReservationsClient.tsx",
      "app/reservations/[id]/ReservationDetailClient.tsx",
      "app/reservations/[id]/NotesActivity.tsx",
      "app/reservations/[id]/DirectDraftBar.tsx",
      "app/reservations/new/NewDirectReservationForm.tsx",
      "app/library/LibraryClient.tsx",
    ]) expect(KNOWN_DEFERRED).not.toContain(f);
  });
});

describe("Sweep A - the server computes the day, the client receives it", () => {
  const read = (f: string) => code(readFileSync(join(SRC, f), "utf8"));

  it("QuoteClient takes `today` as a REQUIRED prop and runs no clock for the warning", () => {
    const ui = read("app/quote/QuoteClient.tsx");
    expect(ui, "the past-start-date warning reads the server value").toContain("startDate < props.today");
    expect(ui, "...declared as required").toContain("today: string }");
    expect(ui, "an optional prop would silently restore the second clock").not.toMatch(/today\?\s*:/);
    expect(ui, "no operationalToday() left in this client body").not.toContain("operationalToday(");
    const page = read("app/quote/page.tsx");
    expect(page).toContain("const today = operationalToday();");
    expect(page, "the builder must actually receive it").toContain("today={today}");
  });

  it("NewDirectReservationForm takes the operator day from the server, not the UTC day", () => {
    const ui = read("app/reservations/new/NewDirectReservationForm.tsx");
    expect(ui).toContain("const today = props.today;");
    expect(ui, "...declared as required").toContain("today: string }");
    expect(ui, "the UTC-day expression must be gone").not.toContain("toISOString().slice(0, 10)");
    expect(ui).not.toMatch(/new Date\(\s*\)/);
    expect(read("app/reservations/new/page.tsx")).toContain("today={operationalToday()}");
  });

  it("LibraryClient pins the operational zone on the dates it renders", () => {
    const ui = read("app/library/LibraryClient.tsx");
    expect(ui).toContain("timeZone: OPERATIONAL_TIME_ZONE");
    expect(ui).toContain('from "@/lib/time/operationalDay"');
  });
});

describe("behaviour: one instant gives one string, whatever the host", () => {
  // Library rows show `updatedAt`, an INSTANT. 21:30 UTC is already the next day in Baku, which is
  // exactly the window where a zone-less formatter renders two different DAYS.
  const INSTANT = "2026-08-01T21:30:00Z";
  const PINNED = { day: "2-digit", month: "short", year: "numeric", timeZone: OPERATIONAL_TIME_ZONE } as const;
  const ZONELESS = { day: "2-digit", month: "short", year: "numeric" } as const;
  const HOSTS = ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"];
  const under = (tz: string, opts: Intl.DateTimeFormatOptions) => {
    const before = process.env.TZ;
    process.env.TZ = tz;
    const s = new Date(INSTANT).toLocaleDateString("en-GB", opts);
    process.env.TZ = before;
    return s;
  };

  it("pinned: every host renders the same day", () => {
    const answers = HOSTS.map((tz) => under(tz, PINNED));
    expect(new Set(answers).size, `got ${answers.join(" | ")}`).toBe(1);
    expect(answers[0], "21:30 UTC is already 02 Aug in Baku").toBe("02 Aug 2026");
  });

  it("zone-less: the same instant disagrees - so the test above is not vacuous", () => {
    expect(under("UTC", ZONELESS)).toBe("01 Aug 2026");
    expect(under("Asia/Baku", ZONELESS)).toBe("02 Aug 2026");
    expect(under("UTC", ZONELESS)).not.toBe(under("Asia/Baku", ZONELESS));
  });
});

describe("the past-start-date warning is a pure function of (startDate, today)", () => {
  // The rule itself is untouched by Sweep A - what moved is WHERE `today` comes from. Pinned so a
  // future edit cannot quietly change when the operator is warned.
  const warns = (startDate: string, today: string) => Boolean(startDate && startDate < today);

  it("yesterday warns, today does not, tomorrow does not", () => {
    expect(warns("2026-08-01", "2026-08-02")).toBe(true);
    expect(warns("2026-08-02", "2026-08-02")).toBe(false);
    expect(warns("2026-08-03", "2026-08-02")).toBe(false);
  });

  it("the Baku/UTC split window is exactly where two clocks used to disagree", () => {
    // 21:30 UTC on 01 Aug: a server on UTC would have said today=01 Aug and stayed silent on a
    // 01 Aug start; the browser in Baku says 02 Aug and warns. One value, one answer, now.
    const instant = new Date("2026-08-01T21:30:00Z");
    expect(operationalToday(instant)).toBe("2026-08-02");
    expect(warns("2026-08-01", operationalToday(instant)), "Baku has already turned the page").toBe(true);
    expect(warns("2026-08-01", instant.toISOString().slice(0, 10)), "the UTC day would have stayed silent").toBe(false);
  });

  it("operationalToday is machine-independent for a given instant", () => {
    const instant = new Date("2026-08-01T21:30:00Z");
    const before = process.env.TZ;
    const answers: string[] = [];
    for (const tz of ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"]) {
      process.env.TZ = tz;
      answers.push(operationalToday(instant));
    }
    process.env.TZ = before;
    expect(new Set(answers).size, `one instant must give one day, got ${answers.join(", ")}`).toBe(1);
  });
});
