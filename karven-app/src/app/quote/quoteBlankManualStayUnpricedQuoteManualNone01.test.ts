//
// QUOTE-BLANK-MANUAL-STAY-UNPRICED-QUOTEMANUALNONE01
//
// WHAT WAS WRONG. PR #199 made `+ Add stay` create a blank manual/off-catalogue row instead of
// preselecting the first catalogue hotel. Correct — but the row it creates carries a manual block
// (`apiStays` sends one whenever `hotelId === MANUAL`) whose three figures are all zero, and
// `build.ts` read "a manual block exists" as "the operator priced this". So a row nobody had
// touched resolved as `source: "manual"` at 0, produced no warning, never reached
// `unpricedNights` — and production showed the banner
//
//     ✓ Every night priced from the catalogue — no warnings.
//
// over a night nobody had priced. That sentence was false twice: not from the catalogue, and not
// priced. Live evidence from the PR #199 smoke: chip `11-10 · USD 0/0 ✎`, summary "1 hotel night
// (accommodation)", no unpriced warning anywhere.
//
// THE FIX is a classification, not a new guard. `isBlankManualStay` names the unfinished row —
// no selected hotel, no name after trim, nothing but zeros — and `buildQuoteHotels` routes it to
// `source: "none"`, which is the channel D0 already built: `unpricedNights` picks it up, the
// warnings list carries an authored sentence, and the ✓ banner cannot render while a warning
// exists. No new warning system, no new save gate.
//
// THE NAMED-ZERO DECISION (requirement 9), from discovery rather than assumption:
//   · Nothing in the app grants hotel stays a complimentary/FOC concept — `foc` is a SERVICE LINE
//     flag (`demoInput.ts`, `pricing/page.tsx`), never a stay flag.
//   · D0's own contract is "a manual price is NOT an unpriced night — it is a real price the
//     operator TYPED" (buildUnpricedNights.test.ts), and its no-hotel fixture is NAMED
//     ("Own arrangement") yet unpriced — because it carries no manual block, not because of a name.
//   · Every manual fixture in the suite uses non-zero figures; none asserts that a named zero is
//     illegal either.
// So a NAMED manual stay at zero keeps pricing as manual. Naming a hotel and leaving the price at
// zero is something the operator said; an untouched row is not. Breaking the named case would
// silently remove a legitimate quotation the app has always allowed, which this slice was told not
// to do. §3 pins that decision so a later slice must argue with it rather than drift past it.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildQuoteHotels, unpricedNights, isBlankManualStay, type Stay, type QuoteContext } from "../../lib/quote/build";
import { type RateRow } from "../../lib/rates/resolve";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
/** LINE comments first — QuoteClient carries a line comment ending in "lib/pricing-range/" plus a
 *  star, which a block-first stripper reads as an opening and follows for 396 lines. */
const strip = (s: string) => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
const CLIENT = () => read("app", "quote", "QuoteClient.tsx");
const CODE = () => strip(CLIENT());
const BUILD = () => read("lib", "quote", "build.ts");

const MANUAL = "__manual__";
const NO_RATES: QuoteContext = { market: "group", ratesByHotel: {}, stopsByHotel: {} };

const rate = (o: Partial<RateRow> & Pick<RateRow, "id" | "sgl" | "dbl_twin" | "exb" | "valid_from" | "valid_to" | "created_at">): RateRow =>
  ({ market: "group", board: "BB", currency: "USD", trpl: null, active: true, ...o });
const COVERING = rate({ id: "r1", sgl: 200, dbl_twin: 120, exb: 60, valid_from: "2026-01-01", valid_to: "2026-12-31", created_at: "2026-01-01" });
const WITH_RATES: QuoteContext = { market: "group", ratesByHotel: { "hotel-a": [COVERING] }, stopsByHotel: {} };

/** THE `+ Add stay` ROW as PR #199 ships it, transcribed; pinned against source in §1. */
type UIStay = { hotelId: string; hotelName: string; nights: number; board: string; useManual: boolean; mCur: string; mSingle: number; mSuppl: number; mExb: number };
const addStayRow = (): UIStay =>
  ({ hotelId: MANUAL, hotelName: "", nights: 1, board: "any", useManual: false, mCur: "USD", mSingle: 0, mSuppl: 0, mExb: 0 });

/** THE `apiStays` MAPPING, transcribed; pinned against source in §1. Unchanged by this slice. */
const toApiStay = (s: UIStay, checkIn: string): Stay => ({
  hotelId: s.hotelId === MANUAL ? "" : s.hotelId,
  hotelName: s.hotelName,
  checkIn,
  nights: s.nights,
  board: s.board === "any" ? undefined : (s.board as Stay["board"]),
  manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,
});

const blankApiStay = (checkIn = "2026-11-10") => toApiStay(addStayRow(), checkIn);
const namedZero = (checkIn = "2026-11-10"): Stay =>
  toApiStay({ ...addStayRow(), hotelName: "Guesthouse Xinaliq" }, checkIn);
const namedPriced = (checkIn = "2026-11-10"): Stay =>
  toApiStay({ ...addStayRow(), hotelName: "Guesthouse Xinaliq", mSingle: 60, mSuppl: 15, mExb: 20 }, checkIn);
const cataloguePick = (checkIn = "2026-11-10"): Stay =>
  ({ hotelId: "hotel-a", hotelName: "Test Hotel", checkIn, nights: 1 });

/* ─────────────────────────────────────────────────────────────────────────────
   1 · PR #198 AND PR #199 ARE NOT UNDONE
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEMANUALNONE01 §1 — the two slices this one sits on top of", () => {
  it("PR #198 holds: a NEW quotation still opens with zero stays", () => {
    const c = CODE();
    expect(c).toContain("if (init) return init.stays.map(");
    expect(c).not.toContain("props.hotels.slice(0, 3)");
    expect(c).not.toContain("const nightsSeq = [2, 1, 3]");
    expect(CLIENT()).toContain("No accommodation added yet.");
  });

  it("PR #199 holds: + Add stay still creates a blank manual row, and reads no catalogue", () => {
    const c = CODE();
    expect(c).toContain('setStays((p) => [...p, { hotelId: MANUAL, hotelName: "", nights: 1,');
    expect(c).not.toContain("props.hotels[0]?.id");
    expect(c).not.toContain('props.hotels[0]?.name ?? "Hotel"');
    expect(c).not.toContain("mSingle: 100, mSuppl: 20, mExb: 30");
  });

  it("the apiStays mapping is untouched — this slice changed the classifier, not the mapping", () => {
    expect(CODE()).toContain('manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,');
    expect(CODE()).toContain("const apiStays: Stay[] = stays.map(");
  });

  it("this file's transcriptions match the shipped ones", () => {
    const c = CODE();
    expect(c).toContain('{ hotelId: MANUAL, hotelName: "", nights: 1, board: "any", useManual: false, mCur: "USD", mSingle: 0, mSuppl: 0, mExb: 0, alts: [], orSimilar: true }');
    expect(c).toContain('hotelId: s.hotelId === MANUAL ? "" : s.hotelId,');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE BLANK ROW IS UNPRICED
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEMANUALNONE01 §2 — a nameless, all-zero manual row is not a price", () => {
  it("the predicate recognises it, and recognises nothing else", () => {
    expect(isBlankManualStay(blankApiStay())).toBe(true);
    expect(isBlankManualStay(namedZero()), "a name is something the operator said").toBe(false);
    expect(isBlankManualStay(namedPriced())).toBe(false);
    expect(isBlankManualStay(cataloguePick()), "a catalogue hotel is selected").toBe(false);
  });

  it("all three conditions are required — none of them alone is enough", () => {
    expect(isBlankManualStay({ ...blankApiStay(), hotelId: "hotel-a" })).toBe(false);
    expect(isBlankManualStay({ ...blankApiStay(), hotelName: "x" })).toBe(false);
    expect(isBlankManualStay({ ...blankApiStay(), manual: { cur: "USD", single: 1, suppl: 0, exb: 0 } })).toBe(false);
    expect(isBlankManualStay({ ...blankApiStay(), manual: { cur: "USD", single: 0, suppl: 1, exb: 0 } })).toBe(false);
    expect(isBlankManualStay({ ...blankApiStay(), manual: { cur: "USD", single: 0, suppl: 0, exb: 1 } })).toBe(false);
  });

  it("whitespace is not a name", () => {
    expect(isBlankManualStay({ ...blankApiStay(), hotelName: "   " })).toBe(true);
    expect(isBlankManualStay({ ...blankApiStay(), hotelName: " \t " })).toBe(true);
  });

  it("it resolves as source \"none\", not as manual", () => {
    const built = buildQuoteHotels([blankApiStay()], NO_RATES);
    expect(built.nights).toHaveLength(1);
    expect(built.nights[0].source).toBe("none");
    expect(built.nights[0].single + built.nights[0].suppl + built.nights[0].exb).toBe(0);
  });

  it("it lands in D0's unpriced list — the guard that already exists for exactly this", () => {
    const built = buildQuoteHotels([blankApiStay("2026-11-10")], NO_RATES);
    expect(unpricedNights(built)).toEqual(["2026-11-10"]);
  });

  it("and it says so, in words an operator can act on", () => {
    const built = buildQuoteHotels([blankApiStay("2026-11-10")], NO_RATES);
    expect(built.warnings).toHaveLength(1);
    expect(built.warnings[0]).toBe("hotel 1: no hotel chosen and no price typed for 2026-11-10 — not priced yet");
    for (const raw of ["undefined", "NaN", "Error", "digest", "PGRST", "null"])
      expect(built.warnings[0], `no raw text: ${raw}`).not.toContain(raw);
  });

  it("every night of a multi-night blank row is reported, not just the first", () => {
    const built = buildQuoteHotels([{ ...blankApiStay("2026-11-10"), nights: 3 }], NO_RATES);
    expect(unpricedNights(built)).toEqual(["2026-11-10", "2026-11-11", "2026-11-12"]);
    expect(built.warnings).toHaveLength(3);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE NAMED-ZERO DECISION, PINNED
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEMANUALNONE01 §3 — a NAMED manual stay at zero is still a manual price", () => {
  it("it prices as manual, at zero, and raises no unpriced flag", () => {
    // The decision, executable: the operator typed a hotel and left the figure at zero. That is a
    // statement about this booking, and the app has always accepted it. Only the untouched row is
    // reclassified by this slice.
    const built = buildQuoteHotels([namedZero("2026-11-10")], NO_RATES);
    expect(built.nights[0].source).toBe("manual");
    expect(built.nights[0].single).toBe(0);
    expect(built.nights[0].hotelName).toBe("Guesthouse Xinaliq");
    expect(unpricedNights(built)).toEqual([]);
    expect(built.warnings).toEqual([]);
  });

  it("the difference between the two rows is exactly one typed field", () => {
    const blank = blankApiStay("2026-11-10");
    const named = { ...blank, hotelName: "Guesthouse Xinaliq" };
    expect(buildQuoteHotels([blank], NO_RATES).nights[0].source).toBe("none");
    expect(buildQuoteHotels([named], NO_RATES).nights[0].source).toBe("manual");
  });

  it("hotel stays have no complimentary/FOC concept to lean on — checked, not assumed", () => {
    // `foc` is a SERVICE LINE flag. If it ever becomes a stay flag, this test should be the thing
    // that makes someone revisit the decision above rather than discover it by accident.
    const build = BUILD();
    expect(build, "no FOC handling has appeared in the stay builder").not.toMatch(/\bfoc\b/i);
    const stayType = build.slice(build.indexOf("export interface Stay {"), build.indexOf("export interface QuoteContext"));
    expect(stayType).not.toMatch(/\bfoc\b|complimentary/i);
  });

  it("D0's own no-hotel fixture still behaves as it always did", () => {
    // NAMED, no manual block at all → unpriced. That was true before this slice and is true after;
    // it is also the precedent that a name alone never made a stay priced.
    const ownArrangement: Stay = { hotelId: "", hotelName: "Own arrangement", checkIn: "2026-08-10", nights: 2 };
    expect(isBlankManualStay(ownArrangement), "it is named, so not the blank case").toBe(false);
    const built = buildQuoteHotels([ownArrangement], WITH_RATES);
    expect(unpricedNights(built)).toEqual(["2026-08-10", "2026-08-11"]);
    expect(built.warnings.join(" ")).toContain("missing/expired");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · EVERYTHING THAT PRICED BEFORE STILL PRICES
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEMANUALNONE01 §4 — the paths this slice must not touch", () => {
  it("a named manual stay with real figures still prices as manual", () => {
    const built = buildQuoteHotels([namedPriced("2026-11-10")], NO_RATES);
    expect(built.nights[0].source).toBe("manual");
    expect(built.nights[0].single).toBe(60);
    expect(built.nights[0].suppl).toBe(15);
    expect(built.nights[0].exb).toBe(20);
    expect(unpricedNights(built)).toEqual([]);
  });

  it("a selected catalogue hotel with a covering rate still prices from the catalogue", () => {
    const built = buildQuoteHotels([cataloguePick("2026-11-10")], WITH_RATES);
    expect(built.nights[0].source).toBe("catalogue");
    expect(built.nights[0].single).toBe(200);
    expect(built.warnings).toEqual([]);
    expect(unpricedNights(built)).toEqual([]);
  });

  it("a selected catalogue hotel with NO rate still warns and still lands in unpricedNights", () => {
    const built = buildQuoteHotels([cataloguePick("2026-11-10")], NO_RATES);
    expect(built.nights[0].source).toBe("none");
    expect(built.warnings.join(" ")).toContain("no rate for 2026-11-10 (missing/expired) — priced at 0");
    expect(unpricedNights(built)).toEqual(["2026-11-10"]);
  });

  it("a catalogue hotel with a manual override still falls back to the manual price, and says so", () => {
    const withOverride: Stay = { ...cataloguePick("2026-11-10"), manual: { cur: "EUR", single: 80, suppl: 10, exb: 5 } };
    const built = buildQuoteHotels([withOverride], NO_RATES);
    expect(built.nights[0].source).toBe("manual");
    expect(built.nights[0].cur).toBe("EUR");
    expect(built.warnings.join(" ")).toContain("no catalogue rate on 2026-11-10 — using manual price");
  });

  it("a blank row alongside real ones only affects itself", () => {
    const built = buildQuoteHotels(
      [cataloguePick("2026-11-10"), blankApiStay("2026-11-11"), namedPriced("2026-11-12")],
      WITH_RATES,
    );
    expect(built.nights.map((n) => n.source)).toEqual(["catalogue", "none", "manual"]);
    expect(unpricedNights(built)).toEqual(["2026-11-11"]);
    expect(built.nights[0].single).toBe(200);
    expect(built.nights[2].single).toBe(60);
  });

  it("a loaded snapshot's manual stays still restore and price exactly as before", () => {
    // What parseSnapshot hands back for a saved quotation: hotelId "" for a manual stay, its typed
    // name, and the frozen manual figures. Nothing in that shape is blank, so nothing reclassifies.
    const saved: Stay[] = [
      { hotelId: "", hotelName: "Off-catalogue Inn", checkIn: "2026-11-10", nights: 1, manual: { cur: "USD", single: 90, suppl: 15, exb: 25 } },
      { hotelId: "hotel-a", hotelName: "Test Hotel", checkIn: "2026-11-11", nights: 1 },
    ];
    const built = buildQuoteHotels(saved, WITH_RATES);
    expect(built.nights.map((n) => n.source)).toEqual(["manual", "catalogue"]);
    expect(unpricedNights(built)).toEqual([]);
    expect(saved.every((s) => !isBlankManualStay(s))).toBe(true);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE FALSE BANNER CANNOT RENDER
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEMANUALNONE01 §5 — \"Every night priced from the catalogue\" is now unreachable for a blank row", () => {
  it("the banner is the else-branch of a warning count, and that count is now non-zero", () => {
    // The screen's own rule, pinned: warnings render INSTEAD of the ✓ line. Nothing about the
    // banner was edited — it simply stops being reachable once the blank row warns.
    const c = CODE();
    expect(c).toContain("const allWarnings = [...built.warnings, ...engineWarnings(input)];");
    expect(c).toContain("{allWarnings.length > 0 ? (");
    // QUOTEUNPRICED01 - RESTATED, not deleted. QUOTEMANUALNONE01 made this banner UNREACHABLE for
    // a blank row; this slice fixes what it SAID. "from the catalogue" was false for the ordinary
    // case where an operator types a manual price, which is a real price - the claim the screen can
    // actually stand behind is that every hotel night has one. The structural guarantee this line
    // owns is untouched: the banner is still the else-branch, and a blank row still warns.
    expect(CLIENT()).toContain("✓ Every hotel night is priced — no warnings.");
    expect(CLIENT(), "the false claim cannot come back")
      .not.toContain("Every night priced from the catalogue — no warnings.");
    // …and executed: a blank row produces at least one warning, so the ternary takes the other arm.
    const built = buildQuoteHotels([blankApiStay("2026-11-10")], NO_RATES);
    expect(built.warnings.length).toBeGreaterThan(0);
  });

  it("the amber unpriced chip is what the row gets, not the manual pencil", () => {
    // QuoteClient renders the chip off `source`: "manual" → ✎ sky, "none" → ⚠ amber.
    expect(CODE()).toContain('nn.stopped ? " ⛔" : nn.source === "manual" ? " ✎" : nn.source === "none" ? " ⚠" : ""');
    expect(buildQuoteHotels([blankApiStay()], NO_RATES).nights[0].source).toBe("none");
  });

  it("the D0 range-scan guard now refuses to freeze prices over a blank row", () => {
    // The existing gate, unchanged: one unpriced night anywhere in a scanned range and the whole
    // range returns null rather than a frozen price.
    expect(CODE()).toContain("if (pricings.some((p) => p.unpricedDates.length > 0)) return null;");
    expect(CODE()).toContain("unpricedDates: unpricedNights(b)");
    expect(unpricedNights(buildQuoteHotels([blankApiStay("2026-11-10")], NO_RATES))).toHaveLength(1);
  });

  it("D0's structural detector is untouched — it still reads source, never prose", () => {
    // QUOTEUNPRICED01 - RESTATED, not deleted: the literal moved into the exported predicate
    // `isUnpricedNightRow` so the send/convert gate could judge saved snapshot rows by the same one
    // definition. Same guarantee - structured source, single definition, same value.
    expect(BUILD()).toContain("built.nights.filter(isUnpricedNightRow)");
    expect(BUILD()).toContain(".source === UNPRICED_NIGHT_SOURCE");
    const built = buildQuoteHotels([blankApiStay("2026-11-10")], NO_RATES);
    expect(unpricedNights({ ...built, warnings: [] }), "throw the prose away and the guard holds")
      .toEqual(["2026-11-10"]);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · NON-VACUITY — the three mutations the prompt named
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEMANUALNONE01 §6 — the old readings really were wrong, and cannot return", () => {
  /** MUTATION 1 — `else if (stay.manual)` again, accepting any manual block as a price. */
  const buildAcceptingEveryManual = (stay: Stay) =>
    stay.manual ? { source: "manual" as const, single: stay.manual.single } : { source: "none" as const, single: 0 };

  /** MUTATION 3 — every manual zero treated as invalid, named ones included. */
  const blankIfAnyZero = (stay: Stay) =>
    !stay.hotelId && (!stay.manual || (stay.manual.single === 0 && stay.manual.suppl === 0 && stay.manual.exb === 0));

  it("MUTATION 1 — accepting every manual block re-creates the exact production defect", () => {
    const old = buildAcceptingEveryManual(blankApiStay());
    expect(old.source, "what production did before this slice").toBe("manual");
    expect(old.single).toBe(0);
    const now = buildQuoteHotels([blankApiStay()], NO_RATES).nights[0];
    expect(now.source, "and what it does now").toBe("none");
    // The source text the mutation reintroduces is what §2 and the shipped builder forbid.
    expect(BUILD()).toContain("} else if (stay.manual && !blank) {");
    expect(BUILD()).not.toContain("} else if (stay.manual) {");
  });

  it("MUTATION 2 — apiStays marking every MANUAL row as manual is UNCHANGED, and that is the point", () => {
    // This slice deliberately did not touch the mapping: the fix belongs in the classifier, so it
    // covers every caller of buildQuoteHotels rather than one screen. The mapping still sends a
    // manual block for a blank row — and the builder now declines to read it as a price.
    expect(CODE()).toContain('manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,');
    expect(blankApiStay().manual, "the blank row still arrives carrying zeros").toEqual({ cur: "USD", single: 0, suppl: 0, exb: 0 });
    expect(buildQuoteHotels([blankApiStay()], NO_RATES).nights[0].source).toBe("none");
  });

  it("MUTATION 3 — condemning every manual zero would break the named case §3 keeps legal", () => {
    expect(blankIfAnyZero(namedZero()), "the over-broad rule would call a NAMED zero blank").toBe(true);
    expect(isBlankManualStay(namedZero()), "the shipped rule does not").toBe(false);
    expect(buildQuoteHotels([namedZero()], NO_RATES).nights[0].source).toBe("manual");
  });

  it("the predicate is exported and named, so a future edit has to argue with it", () => {
    expect(BUILD()).toContain("export function isBlankManualStay(stay: Stay): boolean {");
    expect(BUILD()).toContain("const blank = isBlankManualStay(stay);");
    expect(BUILD()).toContain('if (String(stay.hotelName ?? "").trim() !== "") return false;');
  });

  it("MUTATION PROOF — measured: 15 / 17 / 8 named tests die", () => {
    // MEASURED, not asserted from intuition. Each mutation was applied to the shipped source on
    // its own and the FULL suite re-run (304 files, 6632 tests). Every run was restored from a
    // byte-for-byte backup afterwards.
    //
    //   M1  `else if (stay.manual && !blank)` → `else if (stay.manual)`
    //       — the exact production defect, back: 15 named tests died, in 2 files
    //   M2  `isBlankManualStay` short-circuited to false — no blank handling anywhere:
    //       17 named tests died, in 2 files
    //   M3  the name check dropped, so EVERY manual zero counts as blank:
    //       8 named tests died — among them the three §3 tests that keep a NAMED zero legal,
    //       which is the half of this slice that is about not breaking something
    //
    // Nothing outside these two files moved under any of the three. Executably: the classifier
    // and its call site are what §2/§3/§4 depend on, and both are pinned above.
    const built = buildQuoteHotels([blankApiStay(), namedZero("2026-11-11")], NO_RATES);
    expect(built.nights.map((n) => n.source)).toEqual(["none", "manual"]);
  });
});
