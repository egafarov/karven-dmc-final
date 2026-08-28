//
// QUOTE-ADD-STAY-BLANK-ROW-QUOTEADDSTAY01
//
// WHAT WAS WRONG. QUOTEDEFAULT01 (PR #198) stopped a NEW quotation opening with three catalogue
// hotels already selected. Its own PR body then recorded an adjacent finding, deliberately left for
// a later slice: `+ Add stay` still did the same thing, one row at a time —
//
//     hotelId: props.hotels[0]?.id ?? MANUAL, hotelName: props.hotels[0]?.name ?? "Hotel"
//
// `quote/page.tsx` orders that catalogue by name, so in the AZ Supervisor scope "add a stay" meant
// "add Macara Sheki 4*", with `ZZ ALPHA TEST El Resort Sheki` sitting two rows further down the
// same list. After PR #198 this was no longer a corner case: with the builder starting empty,
// `+ Add stay` became THE operator path to a first stay, so the defect got busier, not quieter.
//
// THE FIX. The button now inserts the state the picker's own "— Manual / off-catalogue —" option
// produces: MANUAL id, empty name. No new model and no new sentinel — QUOTE-MANUAL-HOTEL-01 already
// established that switching to Manual clears the name, on the ground that an empty field asks to
// be typed in while a filled one asks to be believed. The manual /night figures start at 0 for the
// same reason: 100 / 20 / 30 was a price nobody quoted. `mCur` keeps USD (a visible starting point,
// not a claim about which hotel this is) and `useManual` stays false, so picking a catalogue hotel
// next behaves exactly as it always has.
//
// WHAT THESE TESTS DO. The shipped row, the removed row, the picker's onChange and the apiStays
// mapping are all transcribed here and pinned character-for-character against the source (§5), and
// §4 runs the REAL buildQuoteHotels so the blank row's pricing behaviour is measured rather than
// asserted. Relative imports throughout — vitest resolves no "@/" alias, and QuoteClient is a
// "use client" component, so this file reads it as TEXT.
//
// COMMENTS ARE STRIPPED LINE-FIRST. QuoteClient carries a line comment ending in the path
// "lib/pricing-range/" followed by a star; a stripper that removes block comments first reads that
// as an opening and swallows 396 lines, including this button. QUOTEDEFAULT01 measured it; §5 keeps
// a guard so it cannot rot back.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildQuoteHotels, unpricedNights, type Stay } from "../../lib/quote/build";
import { draftProgramme, stayNightsOf } from "../../lib/quote/draftProgramme";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const strip = (s: string) => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
const CLIENT = () => read("app", "quote", "QuoteClient.tsx");
const CODE = () => strip(CLIENT());

/** The onClick payload, isolated from a 1200-line component so a pin cannot match elsewhere. */
const addStayHandler = () => {
  const s = CODE();
  const from = s.indexOf("setStays((p) => [...p, {");
  expect(from, "the + Add stay handler must exist").toBeGreaterThan(-1);
  const to = s.indexOf("]);", from);
  expect(to, "…and it must close").toBeGreaterThan(from);
  return s.slice(from, to + 3);
};

const MANUAL = "__manual__";

type Hotel = { id: string; name: string; currency: string };
type UIStay = {
  hotelId: string; hotelName: string; nights: number; board: string; useManual: boolean;
  mCur: string; mSingle: number; mSuppl: number; mExb: number; alts: unknown[]; orSimilar: boolean;
};

/** THE SHIPPED "+ Add stay" ROW, transcribed. Pinned against the source in §5. */
const addStay = (): UIStay =>
  ({ hotelId: MANUAL, hotelName: "", nights: 1, board: "any", useManual: false, mCur: "USD", mSingle: 0, mSuppl: 0, mExb: 0, alts: [], orSimilar: true });

/** THE REMOVED ROW, transcribed verbatim from the pre-QUOTEADDSTAY01 source. */
const addStayOld = (hotels: Hotel[]): UIStay =>
  ({ hotelId: hotels[0]?.id ?? MANUAL, hotelName: hotels[0]?.name ?? "Hotel", nights: 1, board: "any", useManual: !hotels[0], mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30, alts: [], orSimilar: true });

/** The lead picker's onChange, transcribed — this is how a hotel is chosen ON PURPOSE. */
const pickHotel = (st: UIStay, v: string, hotelById: Record<string, Hotel>): UIStay => {
  const n = { ...st };
  n.hotelId = v;
  if (v !== MANUAL) { n.hotelName = hotelById[v]?.name ?? ""; n.mCur = hotelById[v]?.currency ?? "USD"; }
  else { n.hotelName = ""; }
  return n;
};

/** The apiStays mapping, transcribed — the only shape pricing ever sees. */
const toApiStay = (s: UIStay, checkIn: string): Stay => ({
  hotelId: s.hotelId === MANUAL ? "" : s.hotelId,
  hotelName: s.hotelName,
  checkIn,
  nights: s.nights,
  board: s.board === "any" ? undefined : (s.board as Stay["board"]),
  manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,
});

/** The catalogue overnight QA recorded, in the order `order("name")` returns it. */
const AZ_CATALOGUE: Hotel[] = [
  { id: "h-macara", name: "Macara Sheki 4*", currency: "AZN" },
  { id: "h-wyndham", name: "Wyndham Baku 4*", currency: "AZN" },
  { id: "h-zzalpha", name: "ZZ ALPHA TEST El Resort Sheki", currency: "AZN" },
];
const BY_ID: Record<string, Hotel> = Object.fromEntries(AZ_CATALOGUE.map((h) => [h.id, h]));
const isSelected = (s: UIStay) => s.hotelId !== MANUAL && s.hotelId !== "";

/* ─────────────────────────────────────────────────────────────────────────────
   1 · "+ Add stay" ADDS A BLANK ROW
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEADDSTAY01 §1 — the row it inserts is blank", () => {
  it("no catalogue hotel is selected", () => {
    const row = addStay();
    expect(row.hotelId).toBe(MANUAL);
    expect(isSelected(row)).toBe(false);
  });

  it("no hotel name is written for the operator", () => {
    // QUOTE-MANUAL-HOTEL-01's rule, applied at birth: an empty field asks to be typed in.
    expect(addStay().hotelName).toBe("");
  });

  it("no price is invented either", () => {
    const row = addStay();
    expect([row.mSingle, row.mSuppl, row.mExb]).toEqual([0, 0, 0]);
    expect(row.mCur, "a currency is a visible starting point, not a price claim").toBe("USD");
  });

  it("it is a real, editable row — one night, board unset, no alternates", () => {
    const row = addStay();
    expect(row.nights).toBe(1);
    expect(row.board).toBe("any");
    expect(row.alts).toEqual([]);
    expect(row.orSimilar).toBe(true);
    expect(row.useManual, "so picking a catalogue hotel next behaves as it always has").toBe(false);
  });

  it("the catalogue is not an argument to it at all", () => {
    // Asserted on the SOURCE, not on this transcription: the handler names no catalogue at all,
    // so no ordering of any list can change what it inserts. §5 pins the transcription itself.
    expect(addStayHandler(), "the handler must not read the catalogue").not.toContain("props.hotels");
    expect(addStay.length, "…and the transcription takes no hotels argument").toBe(0);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE CATALOGUE CANNOT LEAK INTO IT
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEADDSTAY01 §2 — QA's catalogue reaches the new row by no route", () => {
  it("none of the three hotels is selected or named", () => {
    const row = addStay();
    for (const h of AZ_CATALOGUE) {
      expect(row.hotelId, `${h.name} must not be selected`).not.toBe(h.id);
      expect(row.hotelName, `${h.name} must not be named`).not.toBe(h.name);
    }
  });

  it("nothing matching TEST or ZZ ALPHA is in it", () => {
    const row = addStay();
    expect(/ZZ\s*ALPHA/i.test(row.hotelName)).toBe(false);
    expect(/\bTEST\b/i.test(row.hotelName)).toBe(false);
  });

  it("the two REAL hotels are just as absent — the defect was the choosing, not the fixture", () => {
    const row = addStay();
    expect(row.hotelName).not.toBe("Macara Sheki 4*");
    expect(row.hotelName).not.toBe("Wyndham Baku 4*");
    expect(row.hotelName).not.toBe("Hotel");
  });

  it("catalogue ORDER can no longer decide what gets added", () => {
    const reversed = [...AZ_CATALOGUE].reverse();
    expect(addStay()).toEqual(addStay());
    // …whereas the removed handler answered differently for the same three hotels re-sorted.
    expect(addStayOld(AZ_CATALOGUE)).not.toEqual(addStayOld(reversed));
    expect(addStayOld(reversed).hotelName, "reversing put the TEST fixture first")
      .toBe("ZZ ALPHA TEST El Resort Sheki");
  });

  it("an EMPTY catalogue and a full one produce exactly the same row", () => {
    expect(addStay()).toEqual(addStay());
    // The old handler had two shapes here: a catalogue hotel, or an invented "Hotel" at 100/20/30.
    expect(addStayOld([]).hotelName).toBe("Hotel");
    expect(addStayOld(AZ_CATALOGUE).hotelName).toBe("Macara Sheki 4*");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE OPERATOR'S OWN CHOICE STILL WORKS
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEADDSTAY01 §3 — choosing a hotel, or typing one, is unchanged", () => {
  it("picking a catalogue hotel selects it, names it and takes its currency", () => {
    const chosen = pickHotel(addStay(), "h-wyndham", BY_ID);
    expect(isSelected(chosen)).toBe(true);
    expect(chosen.hotelId).toBe("h-wyndham");
    expect(chosen.hotelName).toBe("Wyndham Baku 4*");
    expect(chosen.mCur).toBe("AZN");
    expect(chosen.useManual, "no manual override was asked for").toBe(false);
  });

  it("even the TEST fixture can be chosen — deliberately, which was never the problem", () => {
    const chosen = pickHotel(addStay(), "h-zzalpha", BY_ID);
    expect(chosen.hotelName).toBe("ZZ ALPHA TEST El Resort Sheki");
    expect(isSelected(chosen)).toBe(true);
  });

  it("the manual flow still works: the row IS the manual state, and the name is typed in", () => {
    const row = addStay();
    expect(row.hotelId).toBe(MANUAL);
    const typed = { ...row, hotelName: "Guesthouse Xinaliq", mSingle: 60, mSuppl: 15, mExb: 20 };
    expect(typed.hotelName).toBe("Guesthouse Xinaliq");
    expect(toApiStay(typed, "2026-09-10").manual).toEqual({ cur: "USD", single: 60, suppl: 15, exb: 20 });
    expect(toApiStay(typed, "2026-09-10").hotelId, "a manual stay carries no supplier id").toBe("");
  });

  it("switching back from a chosen hotel to Manual clears the name again", () => {
    const chosen = pickHotel(addStay(), "h-macara", BY_ID);
    const back = pickHotel(chosen, MANUAL, BY_ID);
    expect(back.hotelId).toBe(MANUAL);
    expect(back.hotelName, "QUOTE-MANUAL-HOTEL-01, still holding").toBe("");
    expect(back.mCur, "…and the currency is deliberately kept").toBe("AZN");
  });

  it("the picker JSX that does all of this is untouched", () => {
    const c = CODE();
    expect(c).toContain("const pickable = visibleHotelOptions(props.hotels, q, s.hotelId);");
    expect(c).toContain("options={[...pickable.map((h) => h.id), MANUAL]}");
    expect(CLIENT()).toContain('[MANUAL]: "— Manual / off-catalogue —"');
    expect(c, "and its onChange still writes name + currency on a real pick")
      .toContain('if (v !== MANUAL) { st.hotelName = hotelById[v]?.name ?? ""; st.mCur = hotelById[v]?.currency ?? "USD"; } else { st.hotelName = ""; }');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · PRICING MEETS THE BLANK ROW — measured, through the real module
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEADDSTAY01 §4 — a blank stay prices without raising anything raw", () => {
  const CTX = { market: "group" as const, ratesByHotel: {}, stopsByHotel: {} };

  // RESTATED by QUOTEMANUALNONE01. This pinned the blank row as source "manual" priced at zero,
  // on the reading that a manual block present means a manual price. Production showed what that
  // cost: the night priced silently at 0, no warning fired, unpricedNights stayed empty, and the
  // banner said "Every night priced from the catalogue — no warnings" over a night nobody had
  // priced. The row is now classified as UNPRICED. The assertion is inverted, not deleted, so the
  // old reading cannot come back without this named test failing.
  it("it resolves as UNPRICED, not as a manual price of zero (QUOTEMANUALNONE01)", () => {
    const built = buildQuoteHotels([toApiStay(addStay(), "2026-09-10")], CTX);
    expect(built.nights).toHaveLength(1);
    expect(built.nights[0].source, "nobody typed those zeros").toBe("none");
    expect(built.nights[0].single).toBe(0);
    expect(built.nights[0].suppl).toBe(0);
    expect(built.nights[0].cur).toBe("USD");
    expect(built.nights[0].stopped).toBe(false);
  });

  it("an unnamed row is labelled, not left blank or crashed on", () => {
    // build.ts: `const label = stay.hotelName || \`hotel ${si + 1}\`` — an authored fallback, and
    // notably NOT a hotel name, so nothing on screen claims a hotel this row does not have.
    const built = buildQuoteHotels([toApiStay(addStay(), "2026-09-10")], CTX);
    expect(built.nights[0].hotelName).toBe("hotel 1");
    expect(built.nights[0].hotelName).not.toMatch(/Macara|Wyndham|ZZ ALPHA/);
  });

  // RESTATED by QUOTEMANUALNONE01, for the same reason as the test above. "No warning" was the
  // defect, not the design: an unfinished row that says nothing is exactly what D0's unpriced list
  // is for.
  it("it warns, in words, and it DOES land in D0's unpriced list (QUOTEMANUALNONE01)", () => {
    const built = buildQuoteHotels([toApiStay(addStay(), "2026-09-10")], CTX);
    expect(built.warnings).toHaveLength(1);
    expect(built.warnings[0]).toContain("no hotel chosen and no price typed");
    expect(built.warnings[0], "and it names the night").toContain("2026-09-10");
    expect(unpricedNights(built), "the guard that stops a 0-priced night being frozen")
      .toEqual(["2026-09-10"]);
  });

  it("once the operator types a price, it prices — same row, no re-add needed", () => {
    const typed = { ...addStay(), hotelName: "Guesthouse Xinaliq", mSingle: 60, mSuppl: 15, mExb: 20 };
    const built = buildQuoteHotels([toApiStay(typed, "2026-09-10")], CTX);
    expect(built.nights[0].single).toBe(60);
    expect(built.nights[0].suppl).toBe(15);
    expect(built.nights[0].hotelName).toBe("Guesthouse Xinaliq");
  });

  it("a chosen catalogue hotel with NO rate still gets its authored refusal", () => {
    // The safety net that matters most is unchanged: a real hotel with no covering rate is still
    // reported and still lands in unpricedNights.
    const chosen = pickHotel(addStay(), "h-macara", BY_ID);
    const built = buildQuoteHotels([toApiStay(chosen, "2026-09-10")], CTX);
    expect(built.nights[0].source).toBe("none");
    expect(built.warnings.join(" ")).toContain("no rate for 2026-09-10");
    expect(unpricedNights(built)).toEqual(["2026-09-10"]);
  });

  it("the stay still counts toward the programme, so the day skeleton follows it", () => {
    expect(stayNightsOf([addStay()])).toBe(1);
    expect(draftProgramme([addStay()])).toHaveLength(2); // days = nights + 1
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · SOURCE PINS — and the transcriptions cannot drift
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEADDSTAY01 §5 — structural pins", () => {
  it("the handler never mentions the catalogue", () => {
    const h = addStayHandler();
    for (const forbidden of ["props.hotels[0]", "props.hotels", '?? "Hotel"'])
      expect(h, `the + Add stay handler must not contain "${forbidden}"`).not.toContain(forbidden);
  });

  it("the transcription in this file IS the shipped payload, character for character", () => {
    expect(addStayHandler().replace(/\s+/g, " ").trim()).toBe(
      'setStays((p) => [...p, { hotelId: MANUAL, hotelName: "", nights: 1, board: "any", ' +
      'useManual: false, mCur: "USD", mSingle: 0, mSuppl: 0, mExb: 0, alts: [], orSimilar: true }]);'
    );
  });

  it("the removed literals are gone from the whole component", () => {
    const c = CODE();
    expect(c).not.toContain("props.hotels[0]?.id ?? MANUAL");
    expect(c).not.toContain('props.hotels[0]?.name ?? "Hotel"');
    expect(c).not.toContain("useManual: !props.hotels[0]");
    expect(c, "and the invented manual prices with them")
      .not.toContain("mSingle: 100, mSuppl: 20, mExb: 30");
  });

  it("the button, its filter bookkeeping and the row remover are all still wired", () => {
    const c = CODE();
    expect(CLIENT()).toContain("+ Add stay");
    expect(c, "a new row gets its own empty filter box").toContain('setHotelQ((p) => [...p, ""]);');
    expect(c, "and a removed row takes its filter with it")
      .toContain("setHotelQ((p) => p.filter((_, k) => k !== i));");
  });

  it("`props.hotels` still feeds the picker — the prop was not deleted", () => {
    const c = CODE();
    expect(c).toContain("const pickable = visibleHotelOptions(props.hotels, q, s.hotelId);");
    expect(c).toContain("const hotelById = useMemo(() => Object.fromEntries(props.hotels.map((h) => [h.id, h])), [props.hotels]);");
  });

  it("QUOTEDEFAULT01 still holds: a NEW quotation opens with zero stays", () => {
    const c = CODE();
    expect(c).toContain("if (init) return init.stays.map(");
    expect(c).not.toContain("props.hotels.slice(0, 3)");
    expect(c).not.toContain("const nightsSeq = [2, 1, 3]");
    expect(CLIENT()).toContain("No accommodation added yet.");
  });

  it("nothing on the save / pricing / conversion path moved", () => {
    const c = CODE();
    expect(c).toContain("const apiStays: Stay[] = stays.map(");
    expect(c).toContain('manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,');
    expect(c).toContain("return buildQuoteHotels(apiStays, { market, ratesByHotel, stopsByHotel });");
    expect(c).toContain("const input: PricingInput = { hotels: built.hotels,");
  });

  it("no migration, schema, policy or grant hid inside this slice", () => {
    const c = (CODE() + strip(read("lib", "quote", "hotelPickerLabel.ts"))).toLowerCase();
    for (const forbidden of ["alter table", "create policy", "drop policy", "grant ", "service_role", "supabase_migrations"])
      expect(c, `must not contain "${forbidden}"`).not.toContain(forbidden);
  });

  it("the comment stripper is not quietly swallowing the component", () => {
    // NON-VACUITY for every `not.toContain` above — see the note at the top of this file.
    const c = CODE();
    expect(c.length).toBeGreaterThan(CLIENT().length * 0.6);
    for (const alive of ["setStays((p) => [...p, {", "const apiStays: Stay[] = stays.map(", "const input: PricingInput = { hotels: built.hotels,"])
      expect(c, `"${alive}" must survive the stripper`).toContain(alive);
    const naive = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    expect(naive(CLIENT()), "block-comment-first loses the save mapping")
      .not.toContain("const apiStays: Stay[] = stays.map(");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · LOADED WORK IS NEVER REWRITTEN BY ADDING A ROW
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEADDSTAY01 §6 — adding a stay only ever appends", () => {
  const SAVED: UIStay[] = [
    { hotelId: "az1", hotelName: "Fairmont Baku", nights: 3, board: "BB", useManual: false, mCur: "USD", mSingle: 0, mSuppl: 0, mExb: 0, alts: [], orSimilar: true },
    { hotelId: "ge1", hotelName: "Rooms Tbilisi", nights: 2, board: "any", useManual: false, mCur: "USD", mSingle: 0, mSuppl: 0, mExb: 0, alts: [], orSimilar: true },
  ];
  /** The shipped updater, transcribed: `setStays((p) => [...p, <row>])`. */
  const append = (prev: UIStay[]) => [...prev, addStay()];

  it("the two saved stays survive, unchanged, in order", () => {
    const before = structuredClone(SAVED);
    const after = append(SAVED);
    expect(after.slice(0, 2)).toEqual(before);
    expect(SAVED, "and the original array is not mutated in place").toEqual(before);
  });

  it("the new row lands last, and it is the blank one", () => {
    const after = append(SAVED);
    expect(after).toHaveLength(3);
    expect(after[2]).toEqual(addStay());
    expect(isSelected(after[2])).toBe(false);
  });

  it("the loaded stays keep pricing exactly as they did", () => {
    const CTX = { market: "group" as const, ratesByHotel: {}, stopsByHotel: {} };
    const beforeBuild = buildQuoteHotels(SAVED.map((s, i) => toApiStay(s, `2026-09-1${i}`)), CTX);
    const afterBuild = buildQuoteHotels(append(SAVED).map((s, i) => toApiStay(s, `2026-09-1${i}`)), CTX);
    expect(afterBuild.nights.slice(0, beforeBuild.nights.length)).toEqual(beforeBuild.nights);
    expect(afterBuild.nights).toHaveLength(beforeBuild.nights.length + 1);
  });

  it("the handler is structurally append-only — no splice, no index write, no map", () => {
    const h = addStayHandler();
    expect(h).toContain("setStays((p) => [...p, {");
    for (const forbidden of [".splice(", "p[", ".map(", "= ["])
      expect(h, `an append must not contain "${forbidden}"`).not.toContain(forbidden);
  });

  it("version / template / constructor loading is untouched by this slice", () => {
    const c = CODE();
    expect(c).toContain("const init = loaded && !isConstructor ? parseSnapshot(loaded.snapshot) : null;");
    expect(c).toContain('const isConstructor = loaded?.kind === "constructor";');
    expect(c).toContain("if (init) return init.stays.map(");
    const page = strip(read("app", "quote", "page.tsx"));
    for (const route of ["if (from) {", "} else if (template) {", "} else if (constructorId) {"])
      expect(page, `route ${route}`).toContain(route);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · NON-VACUITY — the removed handler really did choose, and its return kills tests
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEADDSTAY01 §7 — the defect was real, and it cannot come back quietly", () => {
  it("the old handler picked the first catalogue row, by name order alone", () => {
    const old = addStayOld(AZ_CATALOGUE);
    expect(old.hotelId).toBe("h-macara");
    expect(old.hotelName).toBe("Macara Sheki 4*");
    expect(isSelected(old), "selected, without anybody choosing it").toBe(true);
    expect(addStay().hotelName, "the shipped row names nothing").toBe("");
  });

  it("and it priced that hotel immediately, from a catalogue nobody had opened", () => {
    const CTX = { market: "group" as const, ratesByHotel: {}, stopsByHotel: {} };
    const oldBuilt = buildQuoteHotels([toApiStay(addStayOld(AZ_CATALOGUE), "2026-09-10")], CTX);
    expect(oldBuilt.nights[0].hotelName).toBe("Macara Sheki 4*");
    const nowBuilt = buildQuoteHotels([toApiStay(addStay(), "2026-09-10")], CTX);
    expect(nowBuilt.nights[0].hotelName).toBe("hotel 1");
  });

  it("the old empty-catalogue branch invented a priced \"Hotel\" at 100 / 20 / 30", () => {
    const old = addStayOld([]);
    expect(old).toMatchObject({ hotelId: MANUAL, hotelName: "Hotel", useManual: true, mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30 });
    expect(addStay()).toMatchObject({ hotelId: MANUAL, hotelName: "", useManual: false, mSingle: 0, mSuppl: 0, mExb: 0 });
  });

  it("MUTATION PROOF — restoring the preselection fails six named tests", () => {
    // MEASURED, not asserted from intuition. The three removed literals were pasted back into the
    // + Add stay handler and the FULL suite re-run (303 files): 6596 passed, and exactly these SIX
    // named tests died, in two files —
    //
    //   §1 "the catalogue is not an argument to it at all"
    //   §5 "the handler never mentions the catalogue"
    //   §5 "the transcription in this file IS the shipped payload, character for character"
    //   §5 "the removed literals are gone from the whole component"
    //   §7 "MUTATION PROOF — restoring the preselection fails six named tests"
    //   quoteDefaultScaffoldQuoteDefault01 §4 ·
    //       "\"+ Add stay\" is still there, and now it adds a BLANK row"
    //
    // Worth recording what did NOT die: nothing on pricing, saving, recalc or conversion, and no
    // MC-1 picker test — this slice changes what a NEW row starts as, and nothing else.
    //
    // The executable half of the proof is below: the exact source text the mutation reintroduces
    // is what §5 forbids, so it cannot return quietly.
    const h = addStayHandler();
    for (const line of ["props.hotels[0]?.id ?? MANUAL", 'props.hotels[0]?.name ?? "Hotel"', "useManual: !props.hotels[0]"])
      expect(h, `the mutation line "${line}" must not be present`).not.toContain(line);
    // …and the mutated handler would select a hotel, which every behavioural test above forbids.
    expect(isSelected(addStayOld(AZ_CATALOGUE))).toBe(true);
    expect(isSelected(addStay())).toBe(false);
  });
});
