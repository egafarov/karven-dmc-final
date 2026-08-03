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
 *  (A guard in this repo once failed by matching the comment that documented its own ban.)
 *
 *  ORDER MATTERS, and getting it wrong is not theoretical. This helper used to strip block
 *  comments FIRST. QuoteClient.tsx contains the line comment
 *      // ... See lib/pricing-range/*.
 *  whose path ends in the two characters that OPEN a block comment. Stripping blocks first made
 *  that `/*` swallow everything down to the next `*` + `/` - about 340 lines of live code,
 *  including all three `savedAt` clocks - so the wall-clock scan below silently under-reported
 *  and this file looked cleaner than it is. Found by B0. Line comments now go first, which
 *  removes that path before it can be mistaken for an opener.
 *
 *  This is still a heuristic, not a lexer, so `strippedKeepsLiveCode` below asserts that known
 *  live statements survive - if the stripper ever eats code again, that test fails loudly. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");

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
 *  SHRUNK by B1: both hotels/ files have LEFT this list. HotelsManager's module-level `today()`
 *  factory (the UTC day, called during render in four places) is deleted; the Baku day is now a
 *  required prop threaded from the server page through the manager into the NESTED HotelDetail,
 *  which is what made it its own slice. HotelsClient reads `props.today`. Pinned in "Sweep B".
 *
 *  invoices/[id]/InvoiceClient.tsx  the "paid on" default. MONEY-sensitive: same shape as the
 *                             supplier-payment default PR #92 changed, but it is an AP screen and
 *                             the owner's standing rule is to report money-sensitive hits, not
 *                             change them in a sweep.
 *  quote/QuoteClient.tsx      SHRUNK by B0. The validity-until default no longer reads a clock -
 *                             it counts from the server's Baku day (pinned below). What remains
 *                             here is `savedAt`, stamped inside the SAVE handlers, which is a
 *                             real UTC instant written into the quote SNAPSHOT. That is document
 *                             semantics and needs a product decision, not a sweep.
 *  quote/multi/MultiQuoteClient.tsx  the same `savedAt`, same reason.
 */
const KNOWN_DEFERRED = [
  "app/invoices/[id]/InvoiceClient.tsx",
  "app/quote/QuoteClient.tsx",
  "app/quote/multi/MultiQuoteClient.tsx",
];

describe("the comment stripper does not eat live code", () => {
  // The scans below are only as honest as this helper. B0 found it swallowing ~340 lines of
  // QuoteClient because a path in a line comment ended in the two characters that open a block.
  // These assertions make that failure mode loud instead of silent.
  it("known live statements survive stripping in the file that exposed the bug", () => {
    const ui = code(readFileSync(join(SRC, "app/quote/QuoteClient.tsx"), "utf8"));
    for (const live of ["const s3bStays = useMemo(", "savedAt: new Date().toISOString()", "const snapshot = {"]) {
      expect(ui, `the stripper removed live code: ${live}`).toContain(live);
    }
  });

  it("it still removes both comment kinds", () => {
    expect(code("// gone\nkept1\n/* also\n gone */\nkept2")).toBe("kept1\n\nkept2");
  });
});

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
      "app/hotels/HotelsClient.tsx",
      "app/hotels/HotelsManager.tsx",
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
    expect(ui, "no operational-day call left in this client body").not.toContain("operationalToday(");
    const page = read("app/quote/page.tsx");
    expect(page).toContain("const today = operationalToday();");
    expect(page, "the builder must actually receive it").toContain("today={today}");
  });

  it("B0: the validity-until default counts from the server day, not a clock", () => {
    const ui = read("app/quote/QuoteClient.tsx");
    expect(ui, "the seed starts from the Baku day the server sent").toContain("addDaysStr(props.today,");
    expect(ui, "the UTC-day expression must be gone from the validity seed")
      .not.toMatch(/addDaysStr\(\s*new Date\(\s*\)/);
    // The window itself is untouched - same floor, same minimum, same tenant default.
    expect(ui).toContain("Math.max(1, Math.floor(props.validityDaysDefault ?? 30))");
    // Loaded quotes and templates are still never reseeded.
    expect(ui).toContain('loaded && !isConstructor ? "" : addDaysStr(props.today,');
  });

  it("what is left in QuoteClient is savedAt only, and it is inside the save handlers", () => {
    // Pins the SHAPE of the remaining debt, so "still deferred" cannot quietly mean something
    // new. savedAt is a real UTC instant written into the snapshot - a product decision, not a
    // hydration bug: it never renders, so the two renders cannot disagree about it.
    const ui = code(readFileSync(join(SRC, "app/quote/QuoteClient.tsx"), "utf8"));
    const clocks = ui.split(/\r?\n/).filter((l) => /new Date\(\s*\)|Date\.now\s*\(/.test(l));
    expect(clocks.length, `unexpected clock lines:\n${clocks.join("\n")}`).toBeGreaterThan(0);
    for (const l of clocks) {
      expect(l, `a clock outside savedAt appeared: ${l.trim()}`).toMatch(/savedAt|new Date\(\).toISOString\(\),?$/);
    }
    expect(ui, "and none of them feeds the validity field").not.toMatch(/validUntil[\s\S]{0,80}new Date\(\s*\)/);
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

describe("Sweep B - Hotels takes the operational day from the server", () => {
  const read = (f: string) => code(readFileSync(join(SRC, f), "utf8"));

  it("the hotels page computes the Baku day ONCE and hands it to the client tree", () => {
    const page = read("app/hotels/page.tsx");
    expect(page).toContain("const today = operationalToday();");
    expect(page, "the manager must actually receive it").toContain("today={today}");
  });

  it("HotelsClient takes `today` as a REQUIRED prop and runs no clock", () => {
    const ui = read("app/hotels/HotelsClient.tsx");
    expect(ui).toContain("const today = props.today;");
    expect(ui, "...declared as required").toMatch(/today:\s*string;/);
    expect(ui, "an optional prop would silently restore the second clock").not.toMatch(/today\?\s*:/);
    expect(ui, "no wall clock left in this client body").not.toMatch(/new Date\(\s*\)/);
    expect(ui, "and it does not grow its own operational-day call either").not.toContain("operationalToday(");
  });

  it("the HotelsManager `today()` factory is gone and every former caller reads the prop", () => {
    const ui = read("app/hotels/HotelsManager.tsx");
    expect(ui, "the module-level UTC-day factory itself").not.toMatch(/const\s+today\s*=\s*\(\s*\)\s*=>/);
    expect(ui, "and no call site of it survives").not.toMatch(/today\(\)/);
    expect(ui, "the UTC-day expression must be gone").not.toContain("toISOString().slice(0, 10)");
    expect(ui, "no wall clock left in this client body").not.toMatch(/new Date\(\s*\)/);
    expect(ui, "the rate badges read the server value").toContain("rateStatus(r.valid_from, r.valid_to, props.today)");
    expect(ui, "so do the contract badges").toContain("contractStatus(h.contract_until, props.today)");
    expect(ui, "...declared as required").toContain("today: string }");
    expect(ui, "an optional prop would silently restore the second clock").not.toMatch(/today\?\s*:/);
  });

  it("the NESTED sub-component is THREADED, not defaulted - the part that made this its own slice", () => {
    // HotelDetail is not exported and never mounted from outside, so a default value here would be
    // invisible in review and would quietly reinstate a second clock inside the detail screen.
    const ui = read("app/hotels/HotelsManager.tsx");
    expect(ui, "HotelDetail declares it").toMatch(/function HotelDetail\([^)]*\btoday\b/);
    expect(ui, "...as required, at the end of its own type tail").toContain("onBack: () => void; today: string }");
    expect(ui, "and the one call site passes it down").toContain("<HotelDetail today={props.today}");
    expect(ui, "the resolver tab is fed the same single value").toContain("<HotelsClient today={props.today}");
    expect(ui, "the new-rate seed uses the threaded value").toContain('validFrom: today, validTo: ""');
    expect(ui, "and so does the rate-row badge").toContain("rateStatus(r.valid_from, r.valid_to, today)");
  });
});

describe("Sweep C - the SERVER does not read a day off the wall clock either", () => {
  // THE BLIND SPOT THIS CLOSES. Every scan above filters `ALL` down to CLIENT before looking,
  // because they were built for the TWO-CLOCK defect: a "use client" body renders on two machines,
  // so a clock read during render is read twice. Server components and server actions render once,
  // so they are immune to that - and were therefore never scanned at all. They are NOT immune to
  // the other half of S3e-4: reading the WRONG DAY. Eleven of them were still asking UTC what day
  // it is, which for four hours every night is not the day the operator in Baku is living in.
  //
  // THE DISTINCTION THAT MAKES THIS SAFE. A full instant - `new Date().toISOString()` on an
  // `updated_at` - is a real point in time, and UTC is the correct way to record one. Narrowing a
  // clock to a DAY is a different question: which calendar day is it *here*. Only the narrowing is
  // flagged. A sweep that could not tell these apart would "fix" every audit timestamp in the app
  // and corrupt the ordering they exist to provide.
  //
  // LIMITATION, stated rather than hidden: the matcher reads CHAINED spellings
  // (`new Date().toISOString().slice(0, 10)`), not values routed through a variable. That is
  // deliberate - app/library/page.tsx does `const now = new Date()` and then subtracts
  // `Date.parse(savedAt)` from `now.getTime()`, which is honest instant arithmetic and must stay
  // legal. Catching the variable route needs dataflow, not a regex. If someone launders a day
  // clock through a local, this guard will miss it; the deferred list below is where that would
  // be caught in review instead.
  const SERVER = ALL.filter((f) => !CLIENT.includes(f) && rel(f).startsWith("app/"));

  /** A bare wall clock NARROWED TO A DAY, in every spelling this codebase could plausibly use. */
  const DAY_CLOCK: Array<[string, RegExp]> = [
    ["iso+slice", /new Date\(\s*\)\s*\.toISOString\(\s*\)\s*\.(?:slice|substring|substr)\s*\(\s*0\s*,\s*10\s*\)/],
    ["iso+splitT", /new Date\(\s*\)\s*\.toISOString\(\s*\)\s*\.split\s*\(\s*["'`]T["'`]\s*\)\s*\[\s*0\s*\]/],
    ["getUTCpart", /new Date\(\s*\)\s*\.getUTC(?:FullYear|Month|Date|Day)\s*\(/],
    ["getLocalPart", /new Date\(\s*\)\s*\.get(?:FullYear|Month|Date|Day)\s*\(/],
    ["toLocaleDay", /new Date\(\s*\)\s*\.toLocale(?:Date)?String\s*\(/],
  ];
  const readsDay = (src: string) => DAY_CLOCK.some(([, re]) => re.test(src));

  /** Server files that still read a day off the wall clock, each with the reason it was NOT fixed
   *  by this sweep. Every one of them is either a money path or a persisted-write decision that
   *  belongs to the owner, not to a sweep. This list may SHRINK, never grow. */
  const KNOWN_DEFERRED_SERVER: Array<[string, string]> = [
    ["app/invoices/[id]/page.tsx", "invoice document - money screen, and adjacent to the paid-on date. Explicitly out of scope."],
    ["app/invoices/actions.ts", "invoice money mutations. Explicitly out of scope."],
    ["app/quote/actions.ts", "sent_at is a PERSISTED business field written in the same statement as the prices. Moving the day it stamps is a data-semantics change and the owner's call, not a sweep's."],
    ["app/reports/page.tsx", "the default report window on the money screen. Wrong for roughly four hours a year, and it changes which rows are aggregated by default - deliberately untouched by a non-money sweep."],
    ["app/reservations/costActions.ts", "cost money mutations. Explicitly out of scope."],
    ["app/reservations/dayActions.ts", "the generated-day fallback INVENTS a start date on a write path, and since PR #99 a blank snapshot date reaches it more often. The right answer is probably to REFUSE, as PR #99 does, rather than substitute a different day - a product decision."],
    ["app/reservations/paymentActions.ts", "payment money mutations. Explicitly out of scope."],
    ["app/reservations/segmentActions.ts", "segment money mutations. Explicitly out of scope."],
    ["app/reservations/serviceLineActions.ts", "service-line money mutations. Explicitly out of scope."],
  ];
  const DEFERRED = KNOWN_DEFERRED_SERVER.map(([f]) => f);

  it("the scan is not vacuous - there really are server files, and they are not the client ones", () => {
    expect(SERVER.length).toBeGreaterThan(50);
    expect(SERVER.some((f) => CLIENT.includes(f))).toBe(false);
    expect(SERVER.map(rel)).toContain("app/quotations/page.tsx");
    expect(SERVER.map(rel)).toContain("app/reservations/[id]/voucher/page.tsx");
  });

  it("the matcher flags a day and PERMITS a full instant - the whole safety of this sweep", () => {
    // Load-bearing in both directions. If the left column ever stopped matching, the sweep would
    // go quiet; if the right column ever started matching, the next sweep would rewrite every
    // audit timestamp in the app.
    for (const bad of [
      "const today = new Date().toISOString().slice(0, 10);",
      "const today = new Date().toISOString().substring(0, 10);",
      'const d = new Date().toISOString().split("T")[0];',
      "const year = new Date().getUTCFullYear();",
      "const y = new Date().getFullYear();",
      "new Date().toLocaleDateString(\"en-GB\")",
    ]) expect(readsDay(bad), bad).toBe(true);

    for (const ok of [
      "updated_at: new Date().toISOString()",
      "const now = new Date();",
      "appendBlockLog(log, note, by, new Date().toISOString())",
      'new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC" })',
      "new Date(r.created_at).getTime()",
      "operationalToday()",
    ]) expect(readsDay(ok), ok).toBe(false);
  });

  it("the offender set is EXACTLY the deferred list - it may shrink, never grow", () => {
    const offenders = SERVER.filter((f) => readsDay(code(readFileSync(f, "utf8")))).map(rel).sort();
    expect(offenders).toEqual([...DEFERRED].sort());
  });

  it("every deferred file carries a real reason, not a shrug", () => {
    for (const [file, why] of KNOWN_DEFERRED_SERVER) {
      expect(why.length, file).toBeGreaterThan(40);
      expect(why, file).toMatch(/money|owner|persisted|product decision|out of scope/i);
    }
    expect(new Set(DEFERRED).size, "no duplicates").toBe(DEFERRED.length);
  });

  it("the two screens fixed in this sweep are NOT on the deferred list", () => {
    for (const f of ["app/quotations/page.tsx", "app/reservations/[id]/voucher/page.tsx"]) {
      expect(DEFERRED).not.toContain(f);
    }
  });

  it("...and they take the day from the shared helper instead", () => {
    for (const f of ["app/quotations/page.tsx", "app/reservations/[id]/voucher/page.tsx"]) {
      const src = code(readFileSync(join(SRC, f), "utf8"));
      expect(src, f).toContain("operationalToday");
      expect(readsDay(src), `${f} still reads a wall-clock day`).toBe(false);
    }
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
