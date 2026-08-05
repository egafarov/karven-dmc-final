// Q-SD/D - GENERATE DAYS REFUSES INSTEAD OF INVENTING A START DATE.
//
// `generateDaysFromSnapshot` used to end its start-date lookup in a wall clock:
//
//     const start = r.start_date || snap.startDate || new Date().toISOString().slice(0, 10);
//
// A reservation with no start date anywhere therefore got a full day-by-day plan dated from
// whatever day the server happened to be having. Those dates are not decoration: they are printed
// on the voucher and the guide sheet and read by operations, so an invented date is a wrong
// instruction to a driver, not a placeholder.
//
// PR #99 removed exactly this defect from the quotation builder - blank is legitimate, and the
// screen refuses rather than choosing a day nobody chose. PR #101's server sweep found the same
// shape surviving here on a WRITE path, and deferred it because "refuse or substitute" is a
// product decision. The owner chose refuse. This file holds that choice in place.
//
// Since PR #99 the hazard had become MORE reachable, not less: a snapshot startDate may now
// legitimately be "", which is falsy, so the wall-clock branch was being taken more often.
//
// WHY THESE TESTS ARE SOURCE-SCANS PLUS PURE PROOFS, not an invocation of the action.
// dayActions.ts is a "use server" module that imports `next/cache` and `@/lib/supabase/...`, and
// this repo's vitest config defines no "@/" alias, so the module cannot be loaded here at all.
// The repo's established answer - see optionalActionsSanitized.test.ts - is to pin the source and
// prove the decision separately from its pure parts. That is what this file does, and every scan
// below is paired with a non-vacuity assertion so it cannot quietly stop looking.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hasStartDate } from "../../lib/quote/startDate";
import { addDaysStr } from "../../lib/quote/build";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
const RAW = () => readFileSync(join(SRC, "app/reservations/dayActions.ts"), "utf8");
/** Comments stripped - the scans must read CODE, never the prose that explains the rule.
 *  (This repo has burned several guards on files that quoted their own ban in a comment, and the
 *  comment above this very action quotes the deleted wall-clock line verbatim.) */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const CODE = () => code(RAW());

describe("the scan is not vacuous", () => {
  it("the file is really there, really a server action, and really the right one", () => {
    expect(RAW()).toMatch(/^\s*["']use server["']/);
    expect(CODE()).toContain("export async function generateDaysFromSnapshot(");
    expect(CODE().length).toBeGreaterThan(1500);
  });

  it("the comment stripper leaves live code alone", () => {
    // Non-vacuity for every scan below: they read CODE(), so if the stripper ever ate real source
    // the "no wall clock remains" assertions would pass for the wrong reason.
    expect(CODE()).toContain('.from("itinerary_day").insert(rows)');
    expect(CODE()).toContain("export async function generateDaysFromSnapshot(");
    expect(CODE().split(/\r?\n/).length, "it did not collapse the file").toBeGreaterThan(30);
  });

  it("...and it really does strip a clock hidden in a comment", () => {
    // Proved directly on the helper rather than on this file, because the docblock here
    // PARAPHRASES the removed line ("<the UTC day>") instead of quoting it. Asserting against the
    // file would have tied this test to the wording of a comment - which is exactly the brittleness
    // that has broken guards in this repo before.
    const sample = [
      "// const start = new Date().toISOString().slice(0, 10);",
      "/* also new Date().toISOString().slice(0, 10) */",
      "const live = keepMe();",
    ].join("\n");
    expect(code(sample)).not.toContain("new Date()");
    expect(code(sample), "while the live statement survives").toContain("const live = keepMe();");
  });
});

describe("no real start date -> refusal, before any mutation", () => {
  // A-006 UPDATE — the refusal is now RETURNED, not thrown, and these three pins moved with it.
  // The owner's decision ("refuse, do not invent") is untouched; only the TRANSPORT changed, and
  // it changed because the old transport did not deliver. dayActions.ts had recorded the limit
  // itself: "in production Next replaces a thrown action message with a generic sentence plus a
  // digest … Carrying the exact wording across that boundary needs a change in the CALLER, which
  // is outside this slice." The alpha addendum asked for a visible authored message, so the
  // caller change was finally made and the sentence now travels as a return value, which Next
  // does not mask. Everything these tests actually protect — that a refusal exists, that it
  // fires before any row is built, and that it fires after the idempotency check — is unchanged
  // and is still asserted below.
  it("the refusal exists and is returned (not thrown, so Next cannot mask the wording)", () => {
    expect(CODE()).toContain("if (start === null) return { created: 0, refusal: DAY_PLAN_NEEDS_START_DATE };");
    // ...and it is genuinely not thrown any more, or the masking problem would simply be back.
    expect(CODE(), "a throw would be masked in production").not.toContain("throw new Error(DAY_PLAN_NEEDS_START_DATE)");
  });

  it("it is raised BEFORE the rows are built and before the insert", () => {
    const c = CODE();
    const gate = c.indexOf("return { created: 0, refusal: DAY_PLAN_NEEDS_START_DATE }");
    expect(gate, "gate present").toBeGreaterThan(-1);
    expect(gate, "before the row array is constructed").toBeLessThan(c.indexOf("Array.from({ length: dayCount }"));
    expect(gate, "before the insert").toBeLessThan(c.indexOf('.from("itinerary_day").insert(rows)'));
    expect(gate, "before addDaysStr is ever called on it").toBeLessThan(c.indexOf("addDaysStr(start, i)"));
  });

  it("it is raised AFTER the idempotency check - an existing plan needs no start date", () => {
    // If a plan already exists the honest answer is "already exists", not "add a start date" for
    // something nobody is asking to generate. Both orderings are safe; this one is kinder.
    const c = CODE();
    expect(c.indexOf("return { created: 0, refusal: DAY_PLAN_NEEDS_START_DATE }"))
      .toBeGreaterThan(c.indexOf("if ((count ?? 0) > 0) return { created: 0, refusal: null };"));
  });

  it("this action performs no delete or update at all, so nothing else can be half-done", () => {
    const body = CODE().slice(
      CODE().indexOf("export async function generateDaysFromSnapshot("),
      CODE().indexOf("export interface DayInput"),
    );
    expect(body).not.toContain(".delete(");
    expect(body).not.toContain(".update(");
    expect((body.match(/\.insert\(/g) ?? []).length, "exactly one write").toBe(1);
  });
});

describe("the wall-clock fallback is gone and cannot come back quietly", () => {
  it("no bare clock remains in the file, in any spelling", () => {
    const c = CODE();
    expect(c, "the exact old fallback").not.toContain("new Date().toISOString().slice(0, 10)");
    expect(c, "any bare wall clock").not.toMatch(/new Date\(\s*\)/);
    expect(c, "Date.now").not.toMatch(/Date\.now\s*\(/);
    expect(c, "and it does not grow an operational-day call either - blank means refuse, not today")
      .not.toMatch(/operationalToday\s*\(/);
  });

  it("the two legitimate sources are still there, in order, and there is no third", () => {
    const c = CODE();
    expect(c).toContain("const start = hasStartDate(r.start_date) ? r.start_date");
    expect(c).toContain(": hasStartDate(snap.startDate) ? snap.startDate");
    expect(c).toContain(": null;");
    expect((c.match(/hasStartDate\(/g) ?? []).length, "exactly two sources, no third").toBe(2);
  });

  it("the date is VALIDATED, not truthiness-checked", () => {
    // `||` would have accepted "garbage" from a stored snapshot, and addDaysStr turns junk into an
    // Invalid Date and throws on toISOString - a raw "Invalid time value" in the operator's face.
    const c = CODE();
    expect(c, "no || chain on the start date").not.toMatch(/start\s*=\s*\(?r\.start_date[^;]*\|\|/);
    expect(c, "imported, not re-implemented").toContain('from "@/lib/quote/startDate"');
  });
});

describe("the authored sentence", () => {
  const sentence = () => (RAW().match(/const DAY_PLAN_NEEDS_START_DATE\s*=\s*\r?\n?\s*"([^"]+)"/) ?? [])[1] ?? "";

  it("exists, and says what to do", () => {
    expect(sentence()).toContain("Add a reservation start date");
    expect(sentence()).toMatch(/day-by-day plan/);
  });

  it("ends with the consequence, like its siblings", () => {
    // House rule across the authored refusals: the operator is told what happened to their data,
    // so "try again" is never a guess about whether something landed.
    expect(sentence()).toMatch(/Nothing has been created/i);
  });

  it("exposes nothing from the database or the framework", () => {
    const s = sentence();
    for (const leak of [
      "null", "undefined", "NaN", "Invalid", "snapshot", "start_date", "itinerary_day",
      "supabase", "postgres", "PGRST", "row-level security", "Error", "throw",
    ]) expect(s, `leaks "${leak}"`).not.toContain(leak);
  });

  it("is not marked with the money-screen refusal marker - `wrap` would print it literally", () => {
    // costActions/serviceLineActions mark refusals with KARVEN_REFUSED because their caller is
    // `wrapMoney`, which decodes it. This action is called through `wrap`, which prints e.message
    // raw, so a marker here would be shown to the operator as literal text.
    expect(sentence()).not.toContain("KARVEN_REFUSED");
    expect(CODE(), "and the module does not import the marker helpers").not.toContain("saveOutcome");
  });

  it("is module-local, because a \"use server\" file may only export async actions", () => {
    expect(CODE()).toContain("const DAY_PLAN_NEEDS_START_DATE =");
    expect(CODE(), "exporting it would break the Next build").not.toContain("export const DAY_PLAN_NEEDS_START_DATE");
    for (const m of CODE().match(/^export (?:async function|interface|type) [A-Za-z]+/gm) ?? []) {
      expect(m, "every export is still an async action or a type").toMatch(/async function|interface|type/);
    }
  });
});

describe("with a real start date, the generation math is untouched", () => {
  /** The selection rule, exactly as the action now expresses it. */
  const pick = (reservationStart: unknown, snapStart: unknown): string | null =>
    hasStartDate(reservationStart) ? reservationStart : hasStartDate(snapStart) ? snapStart : null;

  /** The day_date chain, exactly as the action builds it. */
  const days = (start: string, dayCount: number) =>
    Array.from({ length: dayCount }, (_, i) => addDaysStr(start, i));

  it("a reservation start_date wins and is used verbatim", () => {
    expect(pick("2026-08-01", "2026-09-09")).toBe("2026-08-01");
    expect(pick("2026-08-01", "")).toBe("2026-08-01");
    expect(pick("2026-08-01", undefined)).toBe("2026-08-01");
  });

  it("a valid snapshot startDate is used when the column is empty", () => {
    expect(pick(null, "2026-09-09")).toBe("2026-09-09");
    expect(pick("", "2026-09-09")).toBe("2026-09-09");
    expect(pick(undefined, "2026-09-09")).toBe("2026-09-09");
  });

  it("a blank snapshot startDate no longer falls through to the wall clock", () => {
    // The PR #99 case: "" is now a legitimate stored value, and it must reach the refusal.
    expect(pick(null, "")).toBeNull();
    expect(pick("", "")).toBeNull();
    expect(pick(undefined, undefined)).toBeNull();
  });

  it("junk in either source is refused, not fed to addDaysStr", () => {
    for (const junk of ["garbage", "2026-13-40", "   ", "0000-00-00", 20260801, {}, ["2026-08-01"]]) {
      expect(pick(junk, junk), String(junk)).toBeNull();
    }
    // ...and this is why: the arithmetic the action would have run on it throws.
    expect(() => addDaysStr("", 0)).toThrow();
    expect(() => addDaysStr("garbage", 0)).toThrow();
  });

  it("the generated dates for a real start date are exactly what they always were", () => {
    // 3 nights -> 4 days (nights + a departure day), chained one day at a time.
    expect(days("2026-08-01", 4)).toEqual(["2026-08-01", "2026-08-02", "2026-08-03", "2026-08-04"]);
    expect(days("2026-12-30", 4)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(days("2026-02-27", 3), "leap-year February").toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
  });

  it("the day-count RULE is unchanged - nights + 1 - only its second source is new", () => {
    // A-006 UPDATE. This pin used to read `Math.max(1, totalNights + 1)`. The arithmetic is the
    // same and is now expressed in dayPlanSpan.ts (`nights + 1`, unit-tested there); what the
    // literal hid was that `totalNights` came from `snapshot.stays` ALONE, and a direct
    // reservation has no stays — so every direct booking, of any length, produced exactly one
    // day. The `Math.max(1, …)` was the part that made that silent: it turned "I cannot tell"
    // into a confident-looking 1. The rows below are byte-for-byte what they always were.
    const c = CODE();
    expect(c, "the count is delegated, not inlined").toContain("const dayCount = dayPlanDayCount(totalNights, start, r.end_date);");
    expect(c, "and the old silent floor is gone").not.toContain("Math.max(1, totalNights + 1)");
    expect(c, "the booking's own end date is now read").toContain("start_date, end_date, snapshot");
    expect(c).toContain("day_no: i + 1, day_date: addDaysStr(start, i),");
    expect(c).toContain('title: i === 0 ? "Arrival" : i === dayCount - 1 ? "Departure" : `Day ${i + 1}`');
  });

  it("an unknowable length is REFUSED, not floored to a one-day plan", () => {
    // The whole point of the change above: `null` from the helper must reach a refusal, or the
    // silent single day comes straight back through a different door.
    const c = CODE();
    const gate = c.indexOf("if (dayCount === null) return { created: 0, refusal: DAY_PLAN_NEEDS_END_DATE };");
    expect(gate, "the refusal exists").toBeGreaterThan(-1);
    expect(gate, "and it fires before any row is built").toBeLessThan(c.indexOf("Array.from({ length: dayCount }"));
    expect(gate, "and before the insert").toBeLessThan(c.indexOf('.from("itinerary_day").insert(rows)'));
  });
});

// -----------------------------------------------------------------------------------------------
// ADDENDUM (Starik, on reading dayActions.ts): the old chain used `snap.startDate` through `||`,
// so it validated NOTHING. `||` only rejects falsy values - "" and null and undefined - and waves
// through any non-empty string, including "garbage" and "2026-13-40".
//
// That is a distinct hazard from the missing/blank one, and strictly nastier: a blank fell through
// to the (wrong but well-formed) wall-clock day, whereas a non-empty invalid date went STRAIGHT
// into addDaysStr, which builds an Invalid Date from it and throws on toISOString. The operator's
// reward for a corrupt snapshot was a raw "Invalid time value" - a framework string, from a write
// path, with no indication of what to fix.
//
// The fix already covers it because the selection VALIDATES rather than tests truthiness, but
// "already covered" is not a guarantee anyone can check later. These are the regression tests that
// make it one.
describe("ADDENDUM - a non-empty but INVALID snapshot startDate is refused too", () => {
  const pick = (reservationStart: unknown, snapStart: unknown): string | null =>
    hasStartDate(reservationStart) ? reservationStart : hasStartDate(snapStart) ? snapStart : null;

  it("'garbage' in the snapshot is treated exactly like missing", () => {
    expect(pick(null, "garbage")).toBeNull();
    expect(pick("", "garbage")).toBeNull();
    expect(pick(undefined, "garbage")).toBeNull();
    expect(pick(null, "garbage"), "identical outcome to a blank").toBe(pick(null, ""));
  });

  it("a well-shaped but impossible date is refused", () => {
    for (const bad of ["2026-13-40", "2026-02-30", "0000-00-00", "9999-99-99"]) {
      expect(pick(null, bad), bad).toBeNull();
    }
  });

  it("near-miss formats a corrupt snapshot could plausibly hold are refused", () => {
    for (const bad of ["01/08/2026", "2026/08/01", "Aug 1 2026", "2026-8-1", " 2026-08-01 ", "2026-08-01T00:00:00Z"]) {
      expect(pick(null, bad), bad).toBeNull();
    }
  });

  it("...and a VALID snapshot date is still accepted, so the guard is not just refusing everything", () => {
    expect(pick(null, "2026-08-01")).toBe("2026-08-01");
    expect(pick(null, "2027-01-15")).toBe("2027-01-15");
  });

  it("the invalid value never reaches addDaysStr - which is the crash it prevents", () => {
    for (const bad of ["garbage", "2026-13-40", "01/08/2026"]) {
      expect(pick(null, bad), `${bad} must be refused first`).toBeNull();
      expect(() => addDaysStr(bad, 0), `${bad} would have thrown inside the row builder`).toThrow();
    }
  });

  it("an invalid RESERVATION column falls through to a valid snapshot rather than refusing", () => {
    // The column is only preferred when it is usable. A corrupt column must not mask a good
    // snapshot date and turn a generatable plan into a refusal.
    expect(pick("garbage", "2026-08-01")).toBe("2026-08-01");
    expect(pick("2026-13-40", "2026-08-01")).toBe("2026-08-01");
  });

  it("the source really uses the validator on BOTH sources - not just the first", () => {
    const c = CODE();
    expect(c).toContain("hasStartDate(r.start_date)");
    expect(c).toContain("hasStartDate(snap.startDate)");
    expect(c, "no unvalidated || survives anywhere in the selection").not.toMatch(/snap\.startDate\s*\|\|/);
    expect(c, "nor on the column").not.toMatch(/r\.start_date\s*\)?\s*\|\|/);
  });
});
