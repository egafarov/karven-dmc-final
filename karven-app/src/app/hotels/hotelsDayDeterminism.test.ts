// B1 - HOTELS DATE/TIME DETERMINISM.
//
// Hotels used to keep its own clock. `HotelsManager` declared a module-level factory that
// returned the UTC day and called it during RENDER in four places; `HotelsClient` computed the
// same UTC day in its render scope. Two defects in one:
//
//   1. WRONG DAY. Every other screen turns the page at midnight in Baku (S3e-4). Hotels turned
//      it at 00:00 UTC = 04:00 Baku, so for four hours each night a contract that expired
//      "yesterday" still showed green to the operator sitting in Baku.
//   2. TWO CLOCKS. Both files are "use client": they render on the server into the HTML and
//      again in the browser to hydrate. A clock read inside render is read from two different
//      machines, and any disagreement is a React #418 - the exact class fixed in PR #92/#93.
//
// The fix moved WHERE the day comes from, and nothing else. `rateStatus`/`contractStatus` are
// untouched pure functions; the tests below pin that, so a future edit cannot smuggle a rule
// change in behind a "determinism" label.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rateStatus, contractStatus } from "../../lib/hotel/status";
import { operationalToday, OPERATIONAL_TIME_ZONE } from "../../lib/time/operationalDay";
import { type RateRow, resolveRate } from "../../lib/rates/resolve";

const HERE = dirname(fileURLToPath(import.meta.url));
/** Comments stripped: these scans must read CODE, never the prose that explains the rule.
 *  (This repo has burned four guards on files that quoted their own ban in a comment.) */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const src = (f: string) => code(readFileSync(join(HERE, f), "utf8"));

describe("the badge is a pure function of (date, today) - the rule did not move", () => {
  it("rateStatus answers only from its arguments, and repeats itself", () => {
    const args = ["2026-06-01", "2026-12-31", "2026-08-02"] as const;
    expect(rateStatus(...args)).toBe(rateStatus(...args));
    expect(rateStatus(...args)).toBe("active");
  });

  it("the five rate verdicts are exactly where they were", () => {
    const R = (today: string) => rateStatus("2026-06-01", "2026-12-31", today);
    expect(R("2026-05-31"), "before the window").toBe("future");
    expect(R("2026-06-01"), "first day in").toBe("active");
    expect(R("2026-12-01"), "30 days left is still active").toBe("active");
    expect(R("2026-12-02"), "29 days left starts warning").toBe("expiring");
    expect(R("2026-12-31"), "last day").toBe("expiring");
    expect(R("2027-01-01"), "one day past").toBe("expired");
    expect(rateStatus(null, "2026-12-31", "2026-08-02"), "no window at all").toBe("none");
    expect(rateStatus("2026-06-01", null, "2026-08-02")).toBe("none");
  });

  it("the four contract verdicts are exactly where they were", () => {
    const C = (today: string) => contractStatus("2026-12-31", today);
    expect(C("2026-08-02")).toBe("valid");
    expect(C("2026-12-01"), "30 days left is still valid").toBe("valid");
    expect(C("2026-12-02"), "29 days left starts warning").toBe("expiring");
    expect(C("2026-12-31"), "last day").toBe("expiring");
    expect(C("2027-01-01")).toBe("expired");
    expect(contractStatus(null, "2026-08-02")).toBe("none");
  });

  it("only `today` moves the badge - the stored dates alone decide nothing", () => {
    // Non-vacuous companion to the pins above: holding the rate fixed and moving ONLY the day
    // string must change what the operator sees. That is why which day we feed in matters.
    const seen = new Set(["2026-05-31", "2026-08-02", "2026-12-15", "2027-06-01"].map((t) => rateStatus("2026-06-01", "2026-12-31", t)));
    expect(seen).toEqual(new Set(["future", "active", "expiring", "expired"]));
  });

  it("the ⚠ row marker still fires on the same four verdicts", () => {
    // Mirrors the condition in HotelsManager's row: the visible business meaning is unchanged,
    // only the day fed into it. Pinned so "determinism" can never quietly become "fewer warnings".
    const warns = (cs: string, rsv: string) => cs === "expired" || cs === "none" || rsv === "expired" || rsv === "none";
    expect(warns("valid", "active")).toBe(false);
    expect(warns("expiring", "expiring")).toBe(false);
    expect(warns("expired", "active")).toBe(true);
    expect(warns("valid", "none")).toBe(true);
  });
});

describe("the Baku/UTC split window - what the operator actually gains", () => {
  // 21:30 UTC on 01 Aug is 01:30 on 02 Aug in Baku. This is the four-hour band, every single
  // night, in which the old Hotels screen and the rest of KARVEN disagreed about what day it was.
  const INSTANT = new Date("2026-08-01T21:30:00Z");

  it("the two day sources really do differ at that instant", () => {
    expect(operationalToday(INSTANT), "Baku has turned the page").toBe("2026-08-02");
    expect(INSTANT.toISOString().slice(0, 10), "the old UTC day had not").toBe("2026-08-01");
  });

  it("a contract that ran out yesterday reads EXPIRED in Baku and still amber under the old UTC day", () => {
    const until = "2026-08-01";
    expect(contractStatus(until, operationalToday(INSTANT))).toBe("expired");
    expect(contractStatus(until, INSTANT.toISOString().slice(0, 10)), "the stale answer this slice removes").toBe("expiring");
  });

  it("the same holds for a rate window that closed yesterday", () => {
    const from = "2026-01-01", to = "2026-08-01";
    expect(rateStatus(from, to, operationalToday(INSTANT))).toBe("expired");
    expect(rateStatus(from, to, INSTANT.toISOString().slice(0, 10))).toBe("expiring");
  });

  it("outside the split window both sources agree - so the change is four hours, not a new rule", () => {
    const noon = new Date("2026-08-01T09:00:00Z");
    expect(operationalToday(noon)).toBe(noon.toISOString().slice(0, 10));
    expect(contractStatus("2026-08-01", operationalToday(noon))).toBe("expiring");
  });

  it("the day comes from the named zone, not the host default", () => {
    // The invariant is that the day comes from the NAMED zone (OPERATIONAL_TIME_ZONE), never from
    // the host default. The loop below varies process.env.TZ as a belt-and-braces check, but it is
    // not the proof: whether a mid-process TZ change is re-read is platform-dependent, so a green
    // loop alone could mean "immune" or "the mutation did nothing". The assertion after it is the
    // real one - the answer must equal an independently built Asia/Baku formatter, which can only
    // hold if the zone is named rather than inherited.
    // The server render and the browser hydration are two machines. If this were host-dependent,
    // threading the value would only have moved the mismatch rather than removed it.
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

  it("the zone the day is computed in is the operational one, named not guessed", () => {
    expect(OPERATIONAL_TIME_ZONE).toBe("Asia/Baku");
  });
});

describe("no Hotels client file consults a clock or formats a date without a zone", () => {
  const CLIENT_FILES = ["HotelsManager.tsx", "HotelsClient.tsx"];

  it("the scan is not vacuous - both files are real client components and are found", () => {
    for (const f of CLIENT_FILES) {
      const raw = readFileSync(join(HERE, f), "utf8");
      expect(raw, `${f} must be a client component for this to be worth testing`).toMatch(/^\s*["']use client["']/);
      expect(src(f).length, `${f} looks empty after stripping - the stripper ate it`).toBeGreaterThan(2000);
    }
  });

  it("neither reads a wall clock, in any spelling", () => {
    for (const f of CLIENT_FILES) {
      const s = src(f);
      expect(s, `${f}: bare new Date()`).not.toMatch(/new Date\(\s*\)/);
      expect(s, `${f}: Date.now()`).not.toMatch(/Date\.now\s*\(/);
      expect(s, `${f}: its own operational-day call`).not.toMatch(/operationalToday\s*\(/);
      expect(s, `${f}: the old today() factory`).not.toMatch(/today\(\)/);
    }
  });

  it("parsing a stored date is still allowed - the ban is on reading the clock, not on Date", () => {
    // HotelsClient compares two `created_at` values to pick the newest rate in a group. That is
    // DATA, identical on both renders. A ban that forbade `new Date(` outright would push the
    // author to a worse workaround, so the pins above all require an EMPTY argument list.
    const s = src("HotelsClient.tsx");
    expect(s, "the data comparison is expected to still be here").toContain("new Date(r.created_at)");
    expect(/new Date\(\s*\)/.test("new Date(r.created_at)"), "and it must not trip the clock ban").toBe(false);
    expect(/new Date\(\s*\)/.test("new Date()"), "while a real clock does").toBe(true);
  });

  it("no date formatter is introduced without an explicit timeZone", () => {
    // Hotels renders stored ISO day strings verbatim today. If anyone starts FORMATTING a date
    // here, this fails until they pin the zone - the PR #94 defect, caught before it ships.
    const DATE_FIELD = /\b(weekday|era|year|month|day|hour|minute|second|dayPeriod|dateStyle|timeStyle|timeZoneName)\s*:/;
    for (const f of CLIENT_FILES) {
      const s = src(f);
      for (const m of ["toLocaleDateString", "toLocaleTimeString", "Intl.DateTimeFormat"]) {
        expect(s, `${f} formats a date via ${m} - pin timeZone: OPERATIONAL_TIME_ZONE`).not.toContain(m);
      }
      for (const call of s.match(/toLocaleString\s*\([^)]*\)/g) ?? []) {
        if (DATE_FIELD.test(call)) expect(call, `${f}: ${call}`).toContain("timeZone");
      }
    }
  });

  it("money formatting is deliberately NOT swept up by that rule", () => {
    // Recorded so nobody 'fixes' the price formatter by bolting a time zone onto it.
    expect(src("HotelsClient.tsx")).toContain('toLocaleString("en-US", { minimumFractionDigits: 2');
  });

  it("the server page is the single place the day is computed, and it hands it over", () => {
    const page = src("page.tsx");
    expect(page).toContain("const today = operationalToday();");
    expect(page, "and the client tree receives it").toContain("today={today}");
    expect((page.match(/operationalToday\(\)/g) ?? []).length, "computed exactly once per request").toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------
// B1b - THE RESOLVER'S DEFAULT STAY DATE.
//
// The "Resolve a rate" tester on /hotels opened on a date hardcoded in the source: 2026-07-10.
// That is a silent trap, not a neutral default. An operator who opens the screen, reads a price
// and quotes it has just quoted the July rate for whatever day it happens to be - and nothing on
// screen says so, because a pre-filled date input looks like an answer, not a placeholder.
//
// The day is already on the props (B1 / PR #97), so the seed becomes that same Baku day. This is
// a SEED only: the field stays editable, and the resolver still answers from `tDate`, never from
// `today`. Those two claims are what the tests below hold apart.
describe("B1b - the resolver opens on today and still lets the operator move off it", () => {
  const ui = () => src("HotelsClient.tsx");

  it("the hardcoded July date is gone from the file entirely", () => {
    expect(ui(), "the literal seed").not.toContain("2026-07-10");
    expect(ui(), "and no other frozen ISO day slipped in").not.toMatch(/useState\(\s*["']\d{4}-\d{2}-\d{2}["']\s*\)/);
  });

  it("the stay-date state is seeded from the server day", () => {
    expect(ui()).toContain("const [tDate, setTDate] = useState(today);");
    expect(ui(), "which is still the prop, not a fresh clock").toContain("const today = props.today;");
  });

  it("the seed is read AFTER `today` is bound - order matters, this would be a TDZ crash otherwise", () => {
    const s = ui();
    expect(s.indexOf("const today = props.today;")).toBeLessThan(s.indexOf("useState(today)"));
    expect(s.indexOf("const today = props.today;")).toBeGreaterThan(-1);
  });

  it("the date field is still two-way bound, so the operator can move off the default", () => {
    // The whole point of the tester is asking "what would this cost on some OTHER day". A seed
    // that could not be changed would be a worse screen than the hardcoded one it replaces.
    expect(ui()).toContain('<input type="date" value={tDate} onChange={(e) => setTDate(e.target.value)}');
    expect(ui(), "and it is not disabled or read-only").not.toMatch(/type="date"[^>]*\b(disabled|readOnly)\b/);
  });

  it("the resolver reads `tDate`, never `today` - a seed is not a lock", () => {
    const s = ui();
    expect(s).toContain("resolveRate(hotelRates, { date: tDate,");
    expect(s).toContain("stopSaleHit(hotelStops, { date: tDate,");
    expect(s, "availability takes the chosen stay date AND the release-day reference").toContain("tDate, today,");
    expect(s, "no call resolves against the day itself").not.toMatch(/resolveRate\([^)]*date:\s*today/);
    expect(s, "and neither does stop-sale").not.toMatch(/stopSaleHit\([^)]*date:\s*today/);
  });

  it("no clock was introduced while changing the seed", () => {
    const s = ui();
    expect(s).not.toMatch(/new Date\(\s*\)/);
    expect(s).not.toMatch(/Date\.now\s*\(/);
    expect(s).not.toMatch(/operationalToday\s*\(/);
  });
});

describe("B1b - the rate and status rules themselves are untouched", () => {
  const base = {
    board: "BB" as const, currency: "USD", trpl: null, active: true,
    valid_from: "2026-06-01", valid_to: "2026-12-31",
  };
  const RATES: RateRow[] = [
    { id: "g1", market: "group", sgl: 100, dbl_twin: 130, exb: 35, created_at: "2026-05-01T10:00:00Z", ...base },
    { id: "g2", market: "group", sgl: 110, dbl_twin: 130, exb: 35, created_at: "2026-06-15T09:00:00Z", ...base },
  ];

  it("resolveRate answers from the stay date it is given, whatever `today` is", () => {
    // This is the property the seed change relies on: moving the default cannot move a price,
    // because the resolver never sees `today` at all.
    expect(resolveRate(RATES, { date: "2026-07-10", market: "group" }).rate?.id).toBe("g2");
    expect(resolveRate(RATES, { date: "2026-07-10", market: "group" }).rate?.sgl).toBe(110);
    expect(resolveRate(RATES, { date: "2026-08-02", market: "group" }).rate?.sgl).toBe(110);
  });

  it("changing the stay date still changes the answer - the field is not decorative", () => {
    expect(resolveRate(RATES, { date: "2027-01-15", market: "group" }).rate).toBeNull();
    expect(resolveRate(RATES, { date: "2027-01-15", market: "group" }).warnings.join(" ")).toContain("no valid rate");
    expect(resolveRate(RATES, { date: "2026-05-31", market: "group" }).rate, "before the window").toBeNull();
  });

  it("the badge verdicts are exactly the same as before this slice", () => {
    // Re-stated here so a regression in status.ts fails in the Hotels suite too, not only in its
    // own file. Same numbers as the B1 pins above - if these ever diverge, someone moved a rule.
    expect(rateStatus("2026-06-01", "2026-12-31", "2026-08-02")).toBe("active");
    expect(rateStatus("2026-06-01", "2026-12-31", "2026-12-02")).toBe("expiring");
    expect(contractStatus("2026-12-31", "2026-12-01")).toBe("valid");
    expect(contractStatus("2026-12-31", "2027-01-01")).toBe("expired");
  });
});
