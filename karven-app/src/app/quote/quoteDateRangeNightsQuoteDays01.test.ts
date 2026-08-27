// QUOTE-DATE-RANGE-NIGHTS-01 — THE DATE-RANGE ROW WAS COUNTING DAYS AND CALLING THEM NIGHTS.
//
// WHAT WAS REPORTED. During alpha test an employee opened the quote builder on
// /quote?from=66beded4-16a0-4d2d-aa97-45bd578e545f, read the Date Ranges table, and saw a row
//   2026-09-10 -> 2026-09-12   Nights: 3
// and reported it as an off-by-one: hotel semantics are check-in inclusive / check-out exclusive,
// so 10 -> 12 should be 2 nights.
//
// WHAT IS ACTUALLY TRUE, AND WHY THE OBVIOUS FIX WOULD HAVE BEEN A REAL BUG. A row in that table
// is NOT a hotel stay. The panel divides the offer VALIDITY WINDOW - the span of dates on which
// this offer may depart - into sub-ranges at hotel rate-season boundaries. QuoteClient seeds that
// window from [tour start, tour start + validity days] (buildDerivationInput.defaultValidityWindow)
// or from [startDate, validUntil]. Each row is therefore a set of DEPARTURE DATES, and
// mergeAdjacent.departuresInRange enumerates every one of them so the builder can freeze "the
// highest partner price inside this range". 2026-09-10 -> 2026-09-12 really does hold three
// departures: the 10th, the 11th and the 12th.
//
// The live quotation behind the screenshot proves it from the other side: it runs
// 2026-09-10 -> 2026-09-16, 3 stays summing to 6 nights over a 7-day programme. Its tour is SIX
// nights. A cell reading 2 would have been just as wrong as one reading 3 - the cell was never
// about nights at all. The defect is one word in one table header.
//
// So: `inclusiveDays` keeps its `+ 1` (removing it would drop the LAST departure from every price
// scan and from the frozen per-range prices the owner office approves), the number in the cell is
// unchanged, and the column is now called Departure days. This file pins that split so nobody
// "fixes" the arithmetic later.
//
// EVIDENCE CLASS. vitest runs in a NODE environment here (vitest.config.ts sets
// environment: "node"; this repo ships no jsdom), so the UI assertions are SOURCE-TEXT pins over
// the shipped component and the pure date modules are EXECUTED. Timezone independence is proved
// behaviourally over real DST transitions plus a source pin that no local-time getter is used,
// rather than by mutating process.env.TZ mid-run, which is not reliable across platforms.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// Relative, not "@/": this repo's vitest config does not resolve the alias. The SHIPPED
// component uses "@/" because Next does resolve it — only the specs must stay relative.
import { inclusiveDays, addDaysStr, parseUtcDate } from "../../lib/pricing-range/dateRange";
import { departuresInRange } from "../../lib/pricing-range/mergeAdjacent";
import { dateSpanNights, deriveDeparture } from "../../lib/quote/duration";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const read = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const strip = (s: string): string => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

const PANEL = read("components", "pricing-range", "DateRangePreviewPanel.tsx");
const PANEL_CODE = strip(PANEL);
const RANGE_LIB = read("lib", "pricing-range", "dateRange.ts");
const RANGE_CODE = strip(RANGE_LIB);
const DURATION_CODE = strip(read("lib", "quote", "duration.ts"));
const CLIENT = strip(read("app", "quote", "QuoteClient.tsx"));

/** The exact row the employee photographed. */
const REPORTED = { start: "2026-09-10", end: "2026-09-12" } as const;

/* ═══════════ §1 — THE REPORTED ROW: TWO HONEST NUMBERS, TWO DIFFERENT QUESTIONS ═══════════ */

describe("QUOTE-DATE-RANGE-NIGHTS-01 §1 — 2026-09-10 to 2026-09-12", () => {
  it("holds THREE departure days, and that is what the table prints", () => {
    expect(inclusiveDays(REPORTED)).toBe(3);
  });

  it("spans TWO lodging nights, and that is what the stay helper answers", () => {
    expect(dateSpanNights(REPORTED.start, REPORTED.end)).toBe(2);
  });

  it("the two helpers differ by exactly one, on purpose, for every valid span", () => {
    for (const [a, b] of [["2026-09-10", "2026-09-12"], ["2026-01-01", "2026-01-02"],
      ["2026-06-01", "2026-06-30"], ["2026-12-30", "2027-01-02"]] as const) {
      expect(inclusiveDays({ start: a, end: b })! - dateSpanNights(a, b)!).toBe(1);
    }
  });
});

/* ═══════════ §2 — THE DEFECT ITSELF: THE COLUMN NO LONGER CLAIMS TO BE NIGHTS ═══════════ */

describe("QUOTE-DATE-RANGE-NIGHTS-01 §2 — the header says what the cell counts", () => {
  it("[source] the span column is called Departure days", () => {
    // MUTATION TARGET 1: rename it back.
    expect(PANEL_CODE).toContain(">Departure days</th>");
  });

  it("[source] the word Nights is gone from this panel entirely", () => {
    // Assembled at runtime so this guard's own literal cannot satisfy a source scan of itself.
    const stale = ">" + "Nights" + "<";
    expect(PANEL_CODE.includes(stale), "the header must not say Nights").toBe(false);
    expect(/\bNights\b/.test(PANEL_CODE), "no Nights label survives in the panel").toBe(false);
  });

  it("[source] the NUMBER did not change — the cell still renders inclusiveDays", () => {
    // The bug was the word, never the arithmetic. A patch that also changed the value would have
    // broken the departure scan, so the value is pinned as deliberately untouched.
    expect(PANEL_CODE).toContain('{inclusiveDays(r) ?? "—"}');
  });

  it("[source] the header carries a hover explanation, and the cell names itself for a screen reader", () => {
    expect(PANEL_CODE).toContain("It is not the length of the tour.");
    expect(PANEL_CODE).toContain("departure days in ${r.start} to ${r.end}");
  });

  it("[source] the panel prose tells the operator where the tour length actually lives", () => {
    expect(PANEL).toContain("not the length of the tour: the tour nights are shown at the top of the page");
  });
});

/* ═══════════ §3 — THE NUMBER ON SCREEN IS THE NUMBER THE ENGINE PRICES ═══════════ */

describe("QUOTE-DATE-RANGE-NIGHTS-01 §3 — display and calculation share ONE rule", () => {
  it("the printed count equals the number of departures the builder actually prices", () => {
    const departures = departuresInRange(REPORTED, 400);
    expect(departures).toEqual(["2026-09-10", "2026-09-11", "2026-09-12"]);
    expect(departures!.length).toBe(inclusiveDays(REPORTED));
  });

  it("that identity holds across spans, month ends and year ends", () => {
    for (const r of [
      { start: "2026-09-10", end: "2026-09-10" },
      { start: "2026-09-10", end: "2026-09-11" },
      { start: "2026-09-28", end: "2026-10-02" },
      { start: "2026-12-30", end: "2027-01-02" },
      { start: "2028-02-26", end: "2028-03-02" },
    ]) {
      expect(departuresInRange(r, 400)!.length, `${r.start}..${r.end}`).toBe(inclusiveDays(r));
    }
  });

  it("[source] both read the SAME helper — the panel cannot drift from the price scan", () => {
    expect(strip(read("lib", "pricing-range", "mergeAdjacent.ts"))).toContain("const days = inclusiveDays(range);");
    expect(PANEL_CODE).toContain('import { type DateRange, inclusiveDays } from "@/lib/pricing-range/dateRange";');
  });

  it("[source] the builder feeds the panel the same ranges it prices, through departuresInRange", () => {
    expect(CLIENT).toContain("const departures = departuresInRange(range, D0_MAX_DEPARTURE_SCAN_DAYS);");
  });
});

/* ═══════════ §4 — NON-VACUITY: THE "OBVIOUS FIX" IS THE ACTUAL BUG ═══════════ */

describe("QUOTE-DATE-RANGE-NIGHTS-01 §4 — check-out-exclusive math would break the price scan", () => {
  /** The mutant everybody reaches for first: make inclusiveDays check-out exclusive. */
  const checkoutExclusiveDays = (r: { start: string; end: string }): number =>
    Math.round((parseUtcDate(r.end)!.getTime() - parseUtcDate(r.start)!.getTime()) / 86_400_000);

  it("it would print 2 for the reported row — which is a stay length, not a departure count", () => {
    expect(checkoutExclusiveDays(REPORTED)).toBe(2);
    expect(inclusiveDays(REPORTED)).not.toBe(checkoutExclusiveDays(REPORTED));
  });

  it("it would silently drop the LAST departure of every range from pricing", () => {
    const priced = departuresInRange(REPORTED, 400)!;
    const wouldPrice = priced.slice(0, checkoutExclusiveDays(REPORTED));
    expect(priced).toContain("2026-09-12");
    expect(wouldPrice).not.toContain("2026-09-12"); // the 12th would never be quoted
  });

  it("it would make a one-day validity window price NOTHING at all", () => {
    const oneDay = { start: "2026-09-10", end: "2026-09-10" };
    expect(inclusiveDays(oneDay)).toBe(1);
    expect(departuresInRange(oneDay, 400)).toEqual(["2026-09-10"]);
    expect(checkoutExclusiveDays(oneDay)).toBe(0); // zero departures — the offer would be unsellable
  });

  it("[source] the +1 is still there, and says in writing why it must stay", () => {
    // MUTATION TARGET 2: delete the `+ 1`.
    expect(RANGE_CODE).toContain("Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1");
    expect(RANGE_LIB).toContain("THIS IS A DAY COUNT. IT IS NOT A NIGHT COUNT.");
    expect(RANGE_LIB).toContain("dateSpanNights");
  });
});

/* ═══════════ §5 — THE LODGING RULE: nights = check-out − check-in ═══════════ */

describe("QUOTE-DATE-RANGE-NIGHTS-01 §5 — stay nights, at every boundary", () => {
  it("one night", () => { expect(dateSpanNights("2026-09-10", "2026-09-11")).toBe(1); });

  it("multi-night — the real tour behind the report is SIX nights", () => {
    expect(dateSpanNights("2026-09-10", "2026-09-16")).toBe(6);
    expect(deriveDeparture("2026-09-10", 6)).toBe("2026-09-16"); // departure = arrival + nights
  });

  it("month boundary", () => { expect(dateSpanNights("2026-09-28", "2026-10-02")).toBe(4); });

  it("year boundary", () => { expect(dateSpanNights("2026-12-30", "2027-01-02")).toBe(3); });

  it("leap February counts the 29th; a common year does not", () => {
    expect(dateSpanNights("2028-02-27", "2028-03-01")).toBe(3); // 2028 is a leap year
    expect(dateSpanNights("2027-02-27", "2027-03-01")).toBe(2); // 2027 is not
  });

  it("same-day and reversed follow the EXISTING app rule — null, not a new invented rule", () => {
    expect(dateSpanNights("2026-09-10", "2026-09-10")).toBeNull();
    expect(dateSpanNights("2026-09-12", "2026-09-10")).toBeNull();
    expect(DURATION_CODE).toContain("return days > 0 ? days : null;");
  });

  it("malformed and rolled-over dates are refused rather than guessed", () => {
    expect(dateSpanNights("2026-02-30", "2026-03-02")).toBeNull();
    expect(dateSpanNights("10/09/2026", "2026-09-12")).toBeNull();
    expect(dateSpanNights(null, "2026-09-12")).toBeNull();
  });
});

/* ═══════════ §6 — THE DEPARTURE-DAY RULE, at the same boundaries ═══════════ */

describe("QUOTE-DATE-RANGE-NIGHTS-01 §6 — departure days, at every boundary", () => {
  it("counts both ends", () => {
    expect(inclusiveDays({ start: "2026-09-10", end: "2026-09-11" })).toBe(2);
    expect(inclusiveDays({ start: "2026-09-28", end: "2026-10-02" })).toBe(5);
    expect(inclusiveDays({ start: "2026-12-30", end: "2027-01-02" })).toBe(4);
    expect(inclusiveDays({ start: "2028-02-27", end: "2028-03-01" })).toBe(4);
    expect(inclusiveDays({ start: "2027-02-27", end: "2027-03-01" })).toBe(3);
  });

  it("a single day is one departure; a reversed or malformed range is refused", () => {
    expect(inclusiveDays({ start: "2026-09-10", end: "2026-09-10" })).toBe(1);
    expect(inclusiveDays({ start: "2026-09-12", end: "2026-09-10" })).toBeNull();
    expect(inclusiveDays({ start: "2026-02-30", end: "2026-03-02" })).toBeNull();
  });
});

/* ═══════════ §7 — THE HOST CLOCK CANNOT MOVE EITHER NUMBER ═══════════ */

describe("QUOTE-DATE-RANGE-NIGHTS-01 §7 — timezone and DST independence", () => {
  it("[source] both helpers pin midnight UTC and read UTC fields only", () => {
    // MUTATION TARGET 3: parse without the Z, or read a local-time field.
    expect(RANGE_CODE).toContain('new Date(s + "T00:00:00Z")');
    expect(DURATION_CODE).toContain('new Date(s + "T00:00:00Z")');
    for (const localGetter of ["getDate()", "getMonth()", "getFullYear()", "getHours()", "toLocaleDateString"]) {
      expect(RANGE_CODE.includes(localGetter), `dateRange must not use ${localGetter}`).toBe(false);
      expect(DURATION_CODE.includes(localGetter), `duration must not use ${localGetter}`).toBe(false);
    }
  });

  it("spans that straddle the EU spring-forward are exact", () => {
    // 2026-03-29 is the EU DST start. Local-time arithmetic loses an hour here and rounds wrong
    // in some zones; UTC date-only math does not.
    expect(dateSpanNights("2026-03-28", "2026-03-30")).toBe(2);
    expect(inclusiveDays({ start: "2026-03-28", end: "2026-03-30" })).toBe(3);
    expect(departuresInRange({ start: "2026-03-28", end: "2026-03-30" }, 400))
      .toEqual(["2026-03-28", "2026-03-29", "2026-03-30"]);
  });

  it("spans that straddle the EU fall-back are exact", () => {
    // 2026-10-25 is the EU DST end — the day that gains an hour.
    expect(dateSpanNights("2026-10-24", "2026-10-26")).toBe(2);
    expect(inclusiveDays({ start: "2026-10-24", end: "2026-10-26" })).toBe(3);
  });

  it("spans that straddle the US spring-forward are exact", () => {
    expect(dateSpanNights("2026-03-07", "2026-03-09")).toBe(2);
    expect(inclusiveDays({ start: "2026-03-07", end: "2026-03-09" })).toBe(3);
  });

  it("day-shifting is calendar arithmetic, not clock arithmetic", () => {
    expect(addDaysStr("2026-03-28", 2)).toBe("2026-03-30");
    expect(addDaysStr("2026-10-24", 2)).toBe("2026-10-26");
    expect(addDaysStr("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysStr("2028-02-28", 1)).toBe("2028-02-29");
  });
});

/* ═══════════ §8 — EVERY CALLER OF THE DAY COUNT IS NAMED ═══════════ */

/** Every shipped .ts/.tsx under src, tests excluded. */
function shippedFiles(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) shippedFiles(p, acc);
    else if (/\.tsx?$/.test(e) && !/\.test\.tsx?$/.test(e)) acc.push(p);
  }
  return acc;
}

describe("QUOTE-DATE-RANGE-NIGHTS-01 §8 — no future caller can adopt the day count as nights", () => {
  const owners = shippedFiles(SRC)
    .filter((f) => strip(readFileSync(f, "utf8")).includes("inclusiveDays("))
    .map((f) => f.slice(SRC.length + 1).split(/[\\/]/).join("/"))
    .sort();

  it("[source] the caller list is exactly these four, each a DAY count", () => {
    // MUTATION TARGET 4: a new caller that means nights. Adding one fails here until it is
    // classified, which is the whole point — the helper is easy to reach and easy to misread.
    expect(owners).toEqual([
      "components/pricing-range/DateRangePreviewPanel.tsx", // the Departure days column
      "lib/pricing-range/dateRange.ts",                     // the definition
      "lib/pricing-range/mergeAdjacent.ts",                 // departuresInRange — the price scan
      "lib/reservation/dayPlanSpan.ts",                     // how many DAYS a day plan covers
    ]);
  });

  it("[source] the day-plan span uses it for DAYS and says so", () => {
    const span = read("lib", "reservation", "dayPlanSpan.ts");
    expect(span).toContain("inclusiveDays");
    expect(/day/i.test(span)).toBe(true);
  });

  it("[source] every LODGING night count in the app is check-out exclusive — no stray + 1", () => {
    const NIGHT_MATH: { path: string; needle: string }[] = [
      { path: "lib/quote/duration.ts", needle: "Math.round((b.getTime() - a.getTime()) / 86_400_000)" },
      { path: "lib/reservation/holdStay.ts", needle: "Math.round((b - a) / 86_400_000)" },
      { path: "lib/constructor/drafts.ts", needle: "Math.round((b - a) / 86_400_000)" },
    ];
    for (const { path, needle } of NIGHT_MATH) {
      const src = strip(read(...path.split("/")));
      expect(src, `${path} computes nights`).toContain(needle);
      expect(src.includes(needle + " + 1"), `${path} must not add a night`).toBe(false);
    }
  });
});

/* ═══════════ §9 — PRICING WAS NEVER WRONG, AND IS NOT TOUCHED ═══════════ */

describe("QUOTE-DATE-RANGE-NIGHTS-01 §9 — the cell feeds nothing but the screen", () => {
  it("[source] the day count is rendered, and rendered only — it reaches no price and no save", () => {
    // MUTATION TARGET 5: let the cell's number leak into a price, a total or the approval payload.
    const lines = PANEL_CODE.split("\n").filter((l) => l.includes("inclusiveDays"));
    expect(lines.length, "the import, and the single table cell").toBe(2);
    for (const l of lines)
      for (const money of ["sell", "usd(", "costFor", "pricesFor", "onApprovedChange", "makeSaleRanges"])
        expect(l.includes(money), `inclusiveDays must not sit on a ${money} line`).toBe(false);
  });

  it("[source] the panel persists nothing — no engine, no snapshot, no save action, no supabase", () => {
    for (const forbidden of ["lib/pricing/engine", "lib/quote/snapshot", "quote/actions", "supabase"])
      expect(PANEL_CODE.includes(forbidden), `the panel must not import ${forbidden}`).toBe(false);
  });

  it("[source] tour nights come from the programme decision, never from a date range", () => {
    expect(CLIENT).toContain("const tourNights = durationDecision.ok ? durationDecision.nights : null;");
    expect(CLIENT).toContain("const durationDecision = builderDurationDecision({");
  });

  it("[source] hotel nights come from the stays, and the validity window is a DEPARTURE window", () => {
    expect(CLIENT).toContain("acc += Math.max(0, Math.floor(st.nights));");
    expect(strip(read("lib", "pricing-range", "buildDerivationInput.ts")))
      .toContain("export function defaultValidityWindow(startDate: string | null | undefined, validityDays: number)");
  });

  it("the frozen per-range price still scans every departure, the last one included", () => {
    // The save path prices departuresInRange(...) for each approved range. If the day count ever
    // became check-out exclusive, the dearest departure could be the one that stopped being priced.
    const range = { start: "2026-09-10", end: "2026-09-12" };
    const scanned = departuresInRange(range, 400)!;
    expect(scanned).toHaveLength(inclusiveDays(range)!);
    expect(scanned[scanned.length - 1]).toBe(range.end);
  });
});
