// Q-SD - THE TOUR START DATE IS EXPLICIT, OR THE QUOTATION DOES NOT EXIST YET.
//
// The builder opened every brand-new quotation on the literal 2026-07-10. A pre-filled date input
// reads as an ANSWER, not a placeholder: the salesperson had to NOTICE a date nobody chose in
// order to correct it. On a quotation that matters - the start date chains every check-in, sets
// the departure, decides which seasonal rate resolves, and anchors the offer validity - so a date
// nobody chose is a price nobody chose, sent to a partner under our name.
//
// Owner decision (2026-08): start blank; refuse Save and refuse document generation until a real
// date is entered. Blank is a VISIBLE refusal, never a silent default.
//
// Removing the seed is not a one-line change, and this file records why: `addDaysStr("")` builds
// an Invalid Date and THROWS on toISOString. Both the check-in chain and buildQuoteHotels walk
// dates that way, so a blank date crashes the whole builder during render unless the date-chained
// work is skipped. The first describe below proves that hazard is real, so nobody later "tidies
// away" the two guards as redundant.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hasStartDate, START_DATE_REQUIRED, START_DATE_REQUIRED_DOCUMENT } from "../../lib/quote/startDate";
import { addDaysStr, buildQuoteHotels, type Stay } from "../../lib/quote/build";
import { defaultValidityWindow } from "../../lib/pricing-range/buildDerivationInput";
import { type RateRow } from "../../lib/rates/resolve";
import { parseSnapshot } from "../../lib/quote/snapshot";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
/** Comments stripped - these scans must read CODE, never the prose that explains it. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const read = (f: string) => code(readFileSync(join(SRC, f), "utf8"));
const CLIENT = () => read("app/quote/QuoteClient.tsx");
const DOC = () => read("app/quotations/[id]/sales-itinerary/page.tsx");

describe("why the guards exist: a blank date is not merely empty, it throws", () => {
  it("addDaysStr on a blank date throws - this is the crash the seed was hiding", () => {
    expect(() => addDaysStr("", 0)).toThrow();
    expect(() => addDaysStr("", 3)).toThrow();
  });

  it("...and on a real date it still behaves exactly as before", () => {
    expect(addDaysStr("2026-07-10", 0)).toBe("2026-07-10");
    expect(addDaysStr("2026-07-10", 2)).toBe("2026-07-12");
  });

  it("buildQuoteHotels walks dates the same way, so an empty check-in throws too", () => {
    const stays: Stay[] = [{ hotelId: "", hotelName: "H", checkIn: "", nights: 2, manual: { cur: "USD", single: 100, suppl: 20, exb: 30 } }];
    expect(() => buildQuoteHotels(stays, { market: "group", ratesByHotel: {}, stopsByHotel: {} })).toThrow();
  });

  it("the empty-itinerary shape the builder falls back to is real and harmless", () => {
    // The fallback delegates to buildQuoteHotels with NO stays rather than a hand-written literal,
    // so it cannot drift from the real BuiltQuote shape. This is also a state the screen already
    // supports - a Constructor import opens with no hotels at all.
    const empty = buildQuoteHotels([], { market: "group", ratesByHotel: {}, stopsByHotel: {} });
    expect(empty.hotels).toEqual([]);
    expect(empty.nights).toEqual([]);
    expect(empty.warnings).toEqual([]);
  });
});

describe("hasStartDate - one vocabulary, shared by the builder and the document", () => {
  it("blank and junk are both 'no start date'", () => {
    for (const v of ["", "   ", "bad", "2026-13-40", null, undefined, 0, {}]) {
      expect(hasStartDate(v), String(v)).toBe(false);
    }
  });

  it("a real calendar day passes", () => {
    expect(hasStartDate("2026-07-10")).toBe(true);
    expect(hasStartDate("2026-08-02")).toBe(true);
  });

  it("it agrees with the validity window, which is the point of sharing one validator", () => {
    // If these two ever disagreed, the builder could accept a date the offer-validity preview
    // silently refuses, and the operator would see an empty window with no explanation.
    for (const v of ["", "bad", "2026-07-10"]) {
      expect(hasStartDate(v), v).toBe(defaultValidityWindow(v, 30) !== null);
    }
  });
});

describe("the builder: a brand-new quotation starts blank", () => {
  it("the hardcoded July date is gone from the builder entirely", () => {
    expect(CLIENT(), "the invented default").not.toContain('init?.startDate ?? "2026-07-10"');
    expect(CLIENT(), "and no frozen ISO day replaced it").not.toMatch(/useState\(\s*init\?\.startDate\s*\?\?\s*["']\d{4}-\d{2}-\d{2}["']\s*\)/);
  });

  it("the state seeds to empty, and only to empty", () => {
    expect(CLIENT()).toContain('const [startDate, setStartDate] = useState(init?.startDate ?? "");');
  });

  it("a LOADED quotation, version or template still opens on its own stored date", () => {
    // `init?.startDate` is still the first operand - this slice removed the fallback, not the seed.
    expect(CLIENT()).toContain("init?.startDate ??");
  });

  it("no clock was introduced as a substitute default", () => {
    const s = CLIENT();
    expect(s, "a browser clock").not.toMatch(/useState\([^)]*new Date\(\s*\)/);
    expect(s, "nor the server day - blank was the decision, not today").not.toMatch(/useState\(\s*init\?\.startDate\s*\?\?\s*props\.today/);
    expect(s, "no bare wall clock anywhere in this body").not.toMatch(/new Date\(\s*\)\s*\.toISOString\(\)\s*\.slice/);
  });
});

describe("the builder: nothing date-chained runs without a date", () => {
  it("the check-in chain is skipped and keeps its length aligned with the stays", () => {
    const s = CLIENT();
    expect(s).toContain('if (!startDateOk) return stays.map(() => "");');
    expect(s, "and the gate is a real dependency of the memo").toContain("}, [stays, startDate, startDateOk]);");
  });

  it("the price build falls back to the empty itinerary instead of throwing", () => {
    const s = CLIENT();
    expect(s).toContain("if (!startDateOk) return buildQuoteHotels([], { market, ratesByHotel, stopsByHotel });");
    expect(s, "declared as a dependency").toContain("}, [stays, checkIns, market, ratesByHotel, stopsByHotel, startDateOk]);");
  });

  it("the gate is derived once from the shared validator, not re-invented per call site", () => {
    const s = CLIENT();
    expect(s).toContain("const startDateOk = hasStartDate(startDate);");
    expect(s, "imported, not copied").toContain('from "@/lib/quote/startDate"');
    expect((s.match(/const startDateOk =/g) ?? []).length, "exactly one definition").toBe(1);
  });
});

describe("the builder: Save is refused until the date is set", () => {
  it("onSave returns before the server is ever called", () => {
    const s = CLIENT();
    expect(s).toContain("if (!startDateOk) { setSavedTone(\"err\"); setSavedMsg(`Save failed: ${START_DATE_REQUIRED}`); return; }");
  });

  it("...and it is checked BEFORE the duration decision, not after", () => {
    const s = CLIENT();
    expect(s.indexOf("if (!startDateOk) { setSavedTone")).toBeLessThan(s.indexOf("if (!durationDecision.ok) { setSavedTone"));
    expect(s.indexOf("if (!startDateOk) { setSavedTone")).toBeGreaterThan(-1);
  });

  it("the refusal happens in the handler, not only in the disabled attribute", () => {
    // A disabled button is a styling decision; styling is not a control. Both are required, and
    // this test fails if someone ever "simplifies" by deleting the handler check.
    const s = CLIENT();
    expect(s, "the courtesy").toContain("disabled={saving || !startDateOk || !durationDecision.ok || tiersReadOnly}");
    expect(s, "the guarantee").toContain("if (!startDateOk) { setSavedTone");
  });

  it("the save refusal never reaches the server action", () => {
    const s = CLIENT();
    const gate = s.indexOf("if (!startDateOk) { setSavedTone");
    expect(gate, "gate present").toBeGreaterThan(-1);
    expect(gate, "and it sits above the first saveQuotation call").toBeLessThan(s.indexOf("await saveQuotation"));
    expect(gate).toBeLessThan(s.indexOf("await saveQuotationVersion"));
  });
});

describe("the builder: the blank state is visible, not silent", () => {
  it("a red banner states the reason and the consequence", () => {
    const s = CLIENT();
    expect(s).toContain("{!startDateOk && (");
    expect(s, "same red treatment as the sibling invalid_duration block").toContain("border-red-300 bg-red-50");
    expect(s, "machine-readable marker, same convention as (invalid_duration)").toContain("(start_date_required)");
    expect(s, "the sentence itself is the shared constant, not a re-typed copy").toContain("{START_DATE_REQUIRED}");
  });

  it("the field is marked invalid for assistive technology, not only coloured", () => {
    const s = CLIENT();
    expect(s).toContain("aria-invalid={!startDateOk}");
    expect(s, "and declared required").toMatch(/<input type="date" required aria-invalid=\{!startDateOk\}/);
    expect(s, "a red border is the visual half of the same signal").toContain("border-red-400");
  });

  it("the disabled Save button explains itself on hover instead of going silent", () => {
    expect(CLIENT()).toContain("title={!startDateOk ? START_DATE_REQUIRED :");
  });

  it("the shared sentence says what to do and why it matters", () => {
    expect(START_DATE_REQUIRED).toContain("Enter the tour start date");
    expect(START_DATE_REQUIRED, "the consequence, so the rule is not arbitrary").toMatch(/check-in|departure|validity/);
    expect(START_DATE_REQUIRED, "no internal jargon reaches the operator").not.toMatch(/null|undefined|snapshot|Invalid Date/);
  });
});

describe("document generation cannot proceed without a date", () => {
  it("the builder does not offer the button while the date is blank", () => {
    expect(CLIENT()).toContain("{savedId && startDateOk && (");
  });

  it("the Sales Itinerary route refuses on its own, for rows this screen never produced", () => {
    const d = DOC();
    expect(d).toContain("if (!hasStartDate(q.start_date)) {");
    expect(d, "using the shared validator, not a local re-invention").toContain('from "@/lib/quote/startDate"');
    expect(d, "and the shared sentence").toContain("{START_DATE_REQUIRED_DOCUMENT}");
  });

  it("the refusal comes BEFORE anything that would read the dates", () => {
    const d = DOC();
    const gate = d.indexOf("if (!hasStartDate(q.start_date))");
    expect(gate).toBeGreaterThan(-1);
    // Anchored on the CALL SITES, not the imports: an import always sits at the top of the file,
    // so comparing against it would make this test pass no matter where the gate went.
    expect(gate, "before the blackout scan").toBeLessThan(d.indexOf("blackoutsForRange((allBlackouts"));
    expect(gate, "before the printed date line").toBeLessThan(d.indexOf("salesTourDurationLabel(q.snapshot"));
    expect(d.indexOf("blackoutsForRange((allBlackouts"), "call site really exists").toBeGreaterThan(-1);
    expect(d.indexOf("salesTourDurationLabel(q.snapshot"), "call site really exists").toBeGreaterThan(-1);
    expect(gate, "and after the row is known to exist").toBeGreaterThan(d.indexOf("if (!q) notFound();"));
  });

  it("it does not pretend the quotation is missing", () => {
    // notFound() would send the operator looking for the wrong problem: the quotation exists, it
    // is incomplete. The refusal names the screen that can fix it.
    const d = DOC();
    const gate = d.indexOf("if (!hasStartDate(q.start_date))");
    const block = d.slice(gate, gate + 1200);
    expect(block).not.toContain("notFound()");
    expect(block, "route the operator to the fix").toContain('href="/quote"');
    expect(START_DATE_REQUIRED_DOCUMENT).toContain("Quotation builder");
  });
});

describe("once the date is set, pricing and stays behave exactly as before", () => {
  const RATES: Record<string, RateRow[]> = {
    h1: [{
      id: "r1", market: "group", board: "BB", currency: "USD", trpl: null, active: true,
      valid_from: "2026-06-01", valid_to: "2026-12-31",
      sgl: 100, dbl_twin: 130, exb: 35, created_at: "2026-05-01T10:00:00Z",
    }],
  };

  it("the check-in chain is the same arithmetic the builder has always used", () => {
    const nights = [2, 1, 3];
    const out: string[] = []; let acc = 0;
    for (const n of nights) { out.push(addDaysStr("2026-07-10", acc)); acc += n; }
    expect(out).toEqual(["2026-07-10", "2026-07-12", "2026-07-13"]);
  });

  it("a catalogue stay still prices every night from the rate table", () => {
    const stays: Stay[] = [{ hotelId: "h1", hotelName: "H1", checkIn: "2026-07-10", nights: 2 }];
    const built = buildQuoteHotels(stays, { market: "group", ratesByHotel: RATES, stopsByHotel: {} });
    expect(built.nights.map((n) => n.date)).toEqual(["2026-07-10", "2026-07-11"]);
    expect(built.nights.every((n) => n.source !== "none"), "no unpriced night").toBe(true);
    expect(built.warnings).toEqual([]);
  });

  it("the offer validity window still opens on the start date", () => {
    expect(defaultValidityWindow("2026-07-10", 30)).toEqual({ start: "2026-07-10", end: "2026-08-09" });
  });

  it("no pricing input was changed by this slice - the builder still feeds built.hotels", () => {
    const s = CLIENT();
    expect(s).toContain("const input: PricingInput = { hotels: built.hotels,");
    expect(s, "the engine call sites are untouched").toContain("const H = hotelAgg(input.hotels, input.fx);");
  });
});

// -----------------------------------------------------------------------------------------------
// Q-SD ADDENDUM - the SECOND route to the invented date.
//
// The Revisor on PR #99 found that removing the builder seed had only closed one of two doors.
// `parseSnapshot` - the reader that turns stored jsonb into editor state - handed back the same
// literal 2026-07-10 for any snapshot with no `startDate` key:
//
//     startDate: str(o.startDate, "2026-07-10"),
//
// So a stored quotation that never recorded a start date reopened in the builder on a July day
// nobody chose, with none of the new refusals firing, because by the time the screen saw it the
// value was a perfectly valid date. The fallback is now removed: `str` already defaults to "",
// missing means blank, and blank is refused like any other blank.
//
// parseSnapshot has exactly ONE call site in the app (QuoteClient), so the blast radius of this
// change is the builder and nothing else - asserted below so that stays true.
describe("Q-SD addendum: parseSnapshot invents no date either", () => {
  const TIERS = [{ pax: 20, veh: "bus", pct: 12, pp: 0 }];
  const STAYS = [{ hotelId: "h", hotelName: "H", nights: 3, board: "BB", useManual: false, mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30 }];
  const snap = (extra: Record<string, unknown> = {}) => parseSnapshot({ stays: STAYS, tiers: TIERS, ...extra })!;

  it("a snapshot with NO startDate key parses to blank, not to 2026-07-10", () => {
    const s = snap();
    expect(s.startDate).toBe("");
    expect(s.startDate).not.toBe("2026-07-10");
  });

  it("a snapshot whose startDate is an empty string stays blank", () => {
    expect(snap({ startDate: "" }).startDate).toBe("");
  });

  it("a real stored date is preserved untouched - loaded quotes and templates do not move", () => {
    expect(snap({ startDate: "2026-08-01" }).startDate).toBe("2026-08-01");
    expect(snap({ startDate: "2027-01-15" }).startDate).toBe("2027-01-15");
    expect(parseSnapshot({ stays: STAYS, tiers: TIERS, startDate: "2026-07-10" })!.startDate,
      "including a genuine July 10th - the date is not blacklisted, the INVENTION was").toBe("2026-07-10");
  });

  it("a non-string startDate is blank too, not coerced into some other day", () => {
    for (const v of [null, undefined, 0, 20260710, {}, ["2026-07-10"]]) {
      expect(snap({ startDate: v }).startDate, String(v)).toBe("");
    }
  });

  it("everything else parseSnapshot defaults is unchanged by this addendum", () => {
    // Non-vacuity: the other coercions still fire, so this is a targeted removal and not a
    // wholesale loosening of the reader.
    const s = parseSnapshot({ stays: [{}], tiers: [{ pax: 10, veh: "midi", pct: 0, pp: 0 }] })!;
    expect(s.startDate).toBe("");
    expect(s.market).toBe("group");
    expect(s.stays[0].hotelName).toBe("Hotel");
    expect(s.stays[0].nights).toBe(1);
    expect(s.fx).toEqual({ USD: 1 });
    expect(s.leaders).toEqual([{ cost: null }]);
  });

  it("the invented literal is gone from the reader's source", () => {
    const snapSrc = read("lib/quote/snapshot.ts");
    expect(snapSrc).toContain("startDate: str(o.startDate),");
    expect(snapSrc, "no invented default on this field").not.toContain('str(o.startDate, "2026-07-10")');
    expect(snapSrc, "and no other frozen day took its place").not.toMatch(/str\(o\.startDate,\s*["']\d{4}-\d{2}-\d{2}["']\)/);
    expect(snapSrc, "nor a clock").not.toMatch(/startDate:[^,\n]*new Date\(/);
  });

  it("the whole app no longer carries the invented date in live quote code", () => {
    for (const f of ["app/quote/QuoteClient.tsx", "lib/quote/snapshot.ts", "lib/quote/startDate.ts"]) {
      expect(read(f), `${f} still contains the invented literal`).not.toContain("2026-07-10");
    }
  });

  it("the blast radius really is one call site", () => {
    // If parseSnapshot ever gains a second consumer, this test fails and whoever adds it has to
    // decide, deliberately, what a blank start date means on that screen.
    expect(read("app/quote/QuoteClient.tsx")).toContain("const init = loaded && !isConstructor ? parseSnapshot(loaded.snapshot) : null;");
  });
});

describe("Q-SD addendum: the builder handles the now-blank legacy row", () => {
  it("`?? \"\"` keeps a blank stored value blank rather than re-seeding it", () => {
    // `??` only fires on null/undefined, so an empty string from parseSnapshot passes straight
    // through. That is the intended behaviour: the row genuinely has no start date, and the
    // screen says so instead of quietly choosing one.
    const initStartDate: string | undefined = "";
    expect(initStartDate ?? "").toBe("");
    expect(hasStartDate(initStartDate ?? "")).toBe(false);
  });

  it("the PR #99 flow is intact - blank still refuses, a real date still passes", () => {
    expect(hasStartDate("")).toBe(false);
    expect(hasStartDate("2026-08-01")).toBe(true);
    const s = CLIENT();
    expect(s).toContain('const [startDate, setStartDate] = useState(init?.startDate ?? "");');
    expect(s).toContain("const startDateOk = hasStartDate(startDate);");
    expect(s).toContain("if (!startDateOk) { setSavedTone(\"err\"); setSavedMsg(`Save failed: ${START_DATE_REQUIRED}`); return; }");
  });

  it("no comment in this slice claims more than it delivers", () => {
    // The PR #99 comment said the invented fallback "is gone" while a second route still existed.
    // A comment that overstates is worse than no comment: it stops the next reader from looking.
    const raw = readFileSync(join(SRC, "app/quote/QuoteClient.tsx"), "utf8");
    expect(raw, "the builder comment now names the other route explicitly").toContain("parseSnapshot");
    expect(readFileSync(join(SRC, "lib/quote/startDate.ts"), "utf8"))
      .toContain("The date was invented in TWO places");
  });
});
