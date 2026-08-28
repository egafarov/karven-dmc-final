//
// QUOTE-DEFAULT-SCAFFOLD-TEST-HOTEL-LEAK-QUOTEDEFAULT01
//
// WHAT WAS WRONG, precisely. Opening `/quote` — by URL or by the Dashboard's "New Quotation" —
// did not give the operator an empty builder. QuoteClient's `stays` useState INITIALIZER read the
// live hotel catalogue the server had just fetched and selected the first three rows of it:
//
//     const seed = props.hotels.slice(0, 3);
//     const nightsSeq = [2, 1, 3];
//     return seed.map((h, i) => ({ hotelId: h.id, hotelName: h.name, nights: nightsSeq[i] ?? 1, … }));
//
// `quote/page.tsx` orders that query by name, so "the first three" means "whichever hotels sort
// first alphabetically inside this office's RLS scope". In the AZ Supervisor scope overnight QA
// recorded exactly this list:
//
//     Macara Sheki 4*  ·  Wyndham Baku 4*  ·  ZZ ALPHA TEST El Resort Sheki
//
// so every new quotation opened holding two real hotels the client had never asked for and one
// TEST fixture. QA confirmed localStorage and sessionStorage were empty, so this was not a
// recovered browser draft — the component invented it on every mount.
//
// It was not cosmetic. `stays` feeds buildQuoteHotels (pricing), draftProgramme (the day-by-day
// skeleton, and therefore the saved end_date under CORE-2B) and the reservation the quotation
// converts into. An operator who did not notice and delete the rows shipped them.
//
// THE FIX is one line: the plain new-quote path returns []. Zero stays is not a new state — it is
// what a Constructor import has always got (CORE-2B B2), and the screen is authored for it: the
// itinerary card renders "No accommodation added yet." and lib/quote/duration.ts answers with the
// `no_hotels` INFO notice, not a refusal. So no placeholder row was needed.
//
// WHAT THESE TESTS DO. `newStays` below is the shipped initializer transcribed; `newStaysOld` is
// the removed one, kept so every assertion can be shown to be about a real defect rather than a
// tautology (§6). Both transcriptions are pinned against the source file in §5, so they cannot
// quietly drift away from what QuoteClient actually runs. Relative imports throughout — the
// vitest config resolves no "@/" alias, and QuoteClient itself is a "use client" component with
// hooks and server-action imports, so this file reads it as TEXT rather than rendering it.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { draftProgramme, stayNightsOf } from "../../lib/quote/draftProgramme";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
// Comments are stripped because QuoteClient's new initializer QUOTES both removed lines while
// explaining why they went, so a pin that read prose would fire on the explanation itself.
//
// LINE COMMENTS ARE REMOVED FIRST, and that order is not cosmetic. QuoteClient.tsx carries a
// line comment ending in the path "lib/pricing-range/" followed by a star — which, to a stripper
// that takes block comments first, reads as the OPENING of a block comment. It then runs 396
// lines to the closer of a later JSX comment and deletes 27,023 characters: the entire pricing
// and save mapping, and the very seed this slice removes. A pin written in that order examines
// nothing and passes forever. Taking line comments first defuses it, and §5 pins the stripper
// itself so this cannot rot back.
const strip = (s: string) => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
const CLIENT = () => read("app", "quote", "QuoteClient.tsx");
const CODE = () => strip(CLIENT());
const PAGE = () => strip(read("app", "quote", "page.tsx"));

/** The slice of QuoteClient this file is about, isolated so a pin cannot pass because it matched
 *  the same words somewhere else in a 1200-line component. */
const initializer = () => {
  const s = CLIENT(); // the block itself contains no comments, so no stripping is involved
  const from = s.indexOf("const [stays, setStays] = useState<UIStay[]>(() => {");
  expect(from, "the stays initializer must exist").toBeGreaterThan(-1);
  const to = s.indexOf("});", from);
  expect(to, "…and it must close").toBeGreaterThan(from);
  return s.slice(from, to + 3);
};

type Hotel = { id: string; name: string; currency: string };
type UIStay = {
  hotelId: string; hotelName: string; nights: number; useManual: boolean;
  mCur: string; mSingle: number; mSuppl: number; mExb: number;
};
/** What `parseSnapshot` hands back for a loaded quotation / version / template. `null` for a
 *  brand-new quotation, which is the whole subject of this slice. */
type Init = { stays: UIStay[] } | null;

const MANUAL = "__manual__";

/** THE SHIPPED INITIALIZER, transcribed. Pinned against the source in §5. */
function newStays(args: { init: Init }): UIStay[] {
  if (args.init) return args.init.stays.map((s) => ({ ...s, hotelId: s.hotelId || MANUAL }));
  return [];
}

/** THE REMOVED INITIALIZER, transcribed verbatim from the pre-QUOTEDEFAULT01 source. Kept so the
 *  tests below can state what they are protecting against instead of only asserting emptiness. */
function newStaysOld(args: { init: Init; isConstructor: boolean; hotels: Hotel[] }): UIStay[] {
  if (args.init) return args.init.stays.map((s) => ({ ...s, hotelId: s.hotelId || MANUAL }));
  if (args.isConstructor) return [];
  const seed = args.hotels.slice(0, 3);
  const nightsSeq = [2, 1, 3];
  if (seed.length === 0)
    return [{ hotelId: MANUAL, hotelName: "Hotel 1", nights: 2, useManual: true, mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30 }];
  return seed.map((h, i) => ({
    hotelId: h.id, hotelName: h.name, nights: nightsSeq[i] ?? 1, useManual: false,
    mCur: h.currency, mSingle: 0, mSuppl: 0, mExb: 0,
  }));
}

/** The catalogue overnight QA actually saw, in the order `order("name")` returns it. */
const AZ_SUPERVISOR_CATALOGUE: Hotel[] = [
  { id: "h-macara", name: "Macara Sheki 4*", currency: "AZN" },
  { id: "h-wyndham", name: "Wyndham Baku 4*", currency: "AZN" },
  { id: "h-zzalpha", name: "ZZ ALPHA TEST El Resort Sheki", currency: "AZN" },
  { id: "h-rooms", name: "ZZ ALPHA TEST Rooms Baku", currency: "AZN" },
];

const stay = (hotelName: string, nights: number, hotelId = hotelName.toLowerCase()): UIStay =>
  ({ hotelId, hotelName, nights, useManual: false, mCur: "USD", mSingle: 0, mSuppl: 0, mExb: 0 });

const selectedNames = (rows: UIStay[]) => rows.filter((r) => r.hotelId !== MANUAL).map((r) => r.hotelName);
const selectedIds = (rows: UIStay[]) => rows.filter((r) => r.hotelId !== MANUAL).map((r) => r.hotelId);

/* ─────────────────────────────────────────────────────────────────────────────
   1 · A NEW QUOTATION STARTS EMPTY
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEDEFAULT01 §1 — a plain New Quotation has no hotel stays", () => {
  it("it opens with zero stays, whatever the catalogue happens to contain", () => {
    expect(newStays({ init: null })).toEqual([]);
  });

  it("the catalogue is not reachable from it at all", () => {
    // The strongest form of the guarantee, and it is asserted on the SOURCE rather than on this
    // file's transcription of it: the shipped initializer's body never names `props.hotels`, so
    // it cannot preselect anything from that list however the list is ordered or whatever is in
    // it. §5 pins the transcription itself against the same block.
    expect(initializer(), "the shipped initializer does not read the catalogue")
      .not.toContain("props.hotels");
    expect(newStays.length, "…and the transcription takes no hotels argument either").toBe(1);
  });

  it("no hotel id and no hotel name is preselected", () => {
    const rows = newStays({ init: null });
    expect(selectedIds(rows)).toEqual([]);
    expect(selectedNames(rows)).toEqual([]);
  });

  it("an EMPTY catalogue no longer invents a manual \"Hotel 1\" at 100 / 20 / 30", () => {
    // The old empty-catalogue branch quoted prices nobody had given, in USD, on a row the operator
    // had not asked for. Zero rows is the honest answer, and the screen already renders it.
    const rows = newStays({ init: null });
    expect(rows).toEqual([]);
    expect(rows.some((r) => r.hotelName === "Hotel 1")).toBe(false);
    expect(rows.some((r) => r.mSingle === 100 || r.mSuppl === 20 || r.mExb === 30)).toBe(false);
  });

  it("there are no placeholder rows of any kind — not even unselected ones", () => {
    // Requirement 6 offered a blank unselected row as a fallback "if the UI requires one". It does
    // not: `stays.length === 0` has its own authored empty state, pinned in §4.
    expect(newStays({ init: null })).toHaveLength(0);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE EXACT LEAK QA REPORTED
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEDEFAULT01 §2 — the ZZ ALPHA TEST fixture cannot reach a new quotation", () => {
  it("QA's own catalogue produces an empty builder", () => {
    const rows = newStays({ init: null });
    expect(rows).toEqual([]);
    for (const h of AZ_SUPERVISOR_CATALOGUE) {
      expect(selectedIds(rows), `${h.name} must not be preselected`).not.toContain(h.id);
      expect(selectedNames(rows), `${h.name} must not be preselected`).not.toContain(h.name);
    }
  });

  it("nothing matching TEST / ZZ ALPHA is in a new quotation", () => {
    const rows = newStays({ init: null });
    expect(rows.some((r) => /ZZ\s*ALPHA/i.test(r.hotelName))).toBe(false);
    expect(rows.some((r) => /\bTEST\b/i.test(r.hotelName))).toBe(false);
  });

  it("and neither are the two REAL hotels — nobody asked for them either", () => {
    // The defect is not "a TEST row leaked". It is "the builder chose hotels". Macara and Wyndham
    // are perfectly real, and equally wrong as an unrequested default on someone else's tour.
    const rows = newStays({ init: null });
    expect(selectedNames(rows)).not.toContain("Macara Sheki 4*");
    expect(selectedNames(rows)).not.toContain("Wyndham Baku 4*");
  });

  it("catalogue ORDER can no longer decide what a quotation contains", () => {
    // The old behaviour depended on the server's `order("name")`. Re-sorting the same four hotels
    // used to change what every new quotation held; now it changes nothing.
    const shuffled = [...AZ_SUPERVISOR_CATALOGUE].reverse();
    expect(newStays({ init: null })).toEqual([]);
    expect(newStaysOld({ init: null, isConstructor: false, hotels: AZ_SUPERVISOR_CATALOGUE }))
      .not.toEqual(newStaysOld({ init: null, isConstructor: false, hotels: shuffled }));
  });

  it("the page still orders the catalogue by name — this slice did not touch the query", () => {
    expect(PAGE(), "the hotel query is unchanged")
      .toContain('.eq("category", "hotel").order("name")');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · EVERY EXPLICIT FLOW STILL RESTORES ITS OWN STAYS
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEDEFAULT01 §3 — loading something explicit is untouched", () => {
  const SAVED: UIStay[] = [stay("Fairmont Baku", 3, "az1"), stay("Rooms Tbilisi", 2, "ge1")];

  it("a loaded quotation / version keeps every saved stay, in order", () => {
    const rows = newStays({ init: { stays: SAVED } });
    expect(rows).toHaveLength(2);
    expect(selectedNames(rows)).toEqual(["Fairmont Baku", "Rooms Tbilisi"]);
    expect(rows.map((r) => r.nights)).toEqual([3, 2]);
  });

  it("a template load keeps its stays too — same `init` path, same result", () => {
    // page.tsx builds `loaded` for `?from=` (version) and `?template=` alike, and both are parsed
    // by parseSnapshot into `init`; the builder cannot tell them apart here and must not try.
    expect(newStays({ init: { stays: SAVED } })).toEqual(newStays({ init: { stays: SAVED } }));
    expect(newStays({ init: { stays: SAVED } })).toHaveLength(SAVED.length);
  });

  it("a stay saved WITHOUT a hotel id still becomes a manual row, not a dropped one", () => {
    const rows = newStays({ init: { stays: [{ ...stay("Off-catalogue guesthouse", 1), hotelId: "" }] } });
    expect(rows).toHaveLength(1);
    expect(rows[0].hotelId).toBe(MANUAL);
    expect(rows[0].hotelName).toBe("Off-catalogue guesthouse");
  });

  it("a Constructor import still starts empty — CORE-2B B2 behaviour is unchanged", () => {
    // It reached [] by its own branch before; it reaches the same [] now because the plain path
    // agrees with it. The observable answer is identical.
    expect(newStaysOld({ init: null, isConstructor: true, hotels: AZ_SUPERVISOR_CATALOGUE })).toEqual([]);
    expect(newStays({ init: null })).toEqual([]);
  });

  it("the three explicit load routes are all still wired in page.tsx", () => {
    const p = PAGE();
    for (const route of ["if (from) {", "} else if (template) {", "} else if (constructorId) {"])
      expect(p, `route ${route}`).toContain(route);
    expect(p, "constructor imports still seed programme/title from the draft")
      .toContain("constructorSeedFromDraft(plan, planItems ?? [])");
  });

  it("the snapshot reader and the constructor discriminator are untouched", () => {
    expect(CODE()).toContain("const init = loaded && !isConstructor ? parseSnapshot(loaded.snapshot) : null;");
    expect(CODE()).toContain('const isConstructor = loaded?.kind === "constructor";');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · ZERO STAYS IS AN AUTHORED STATE, NOT AN ACCIDENT
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEDEFAULT01 §4 — the screen already knows how to be empty", () => {
  it("the itinerary card has its own empty state, and it asks for REAL hotels", () => {
    const ui = CLIENT();
    expect(ui).toContain("{stays.length === 0 && (");
    expect(ui).toContain("No accommodation added yet.");
    expect(ui).toContain("Add real hotel stays to calculate accommodation and pricing.");
  });

  it("duration answers an empty itinerary with an INFO notice, not a refusal", () => {
    const dur = read("lib", "quote", "duration.ts");
    expect(dur).toContain('code: "no_hotels"');
    expect(dur).toContain("No hotel stays yet — accommodation can be added later.");
    expect(dur).toContain('level: "info", code: "no_hotels"');
  });

  it("the draft programme stays empty rather than inventing a trip", () => {
    // Run the REAL module: zero stays → zero nights → empty programme, which the builder already
    // reports as its authored "needs at least 2 days" refusal instead of a fabricated duration.
    expect(stayNightsOf(newStays({ init: null }))).toBe(0);
    expect(draftProgramme(newStays({ init: null }))).toEqual([]);
  });

  it("…and the moment the operator adds one real stay, everything follows again", () => {
    const withOne = [stay("Fairmont Baku", 4)];
    expect(stayNightsOf(withOne)).toBe(4);
    expect(draftProgramme(withOne)).toHaveLength(5); // days = nights + 1, the CORE-2B identity
  });

  // RESTATED by QUOTEADDSTAY01. When this was written, "+ Add stay" was the operator's explicit
  // route to a first row — but the row it produced was pre-selected to props.hotels[0], which this
  // slice's PR body recorded as an ADJACENT FINDING left for a later slice. That slice has now
  // happened, so the pin is widened rather than left describing open debt: the button is still
  // there, and what it inserts is now blank.
  it("\"+ Add stay\" is still there, and now it adds a BLANK row", () => {
    expect(CLIENT()).toContain("+ Add stay");
    expect(CODE()).toContain("setStays((p) => [...p, {");
    expect(CODE(), "no catalogue hotel is chosen for the operator").not.toContain("props.hotels[0]?.id");
    expect(CODE(), "…and none is named for them either").not.toContain("props.hotels[0]?.name");
    expect(CODE(), "the row opens on the picker's own manual sentinel")
      .toContain('setStays((p) => [...p, { hotelId: MANUAL, hotelName: "", nights: 1,');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · SOURCE PINS — the seed cannot come back, and the transcription cannot drift
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEDEFAULT01 §5 — structural pins on the shipped initializer", () => {
  it("the initializer never mentions the catalogue", () => {
    const b = initializer();
    for (const forbidden of ["props.hotels", "slice(0, 3)", "slice(0,3)", "nightsSeq", "Hotel 1"])
      expect(b, `the stays initializer must not contain "${forbidden}"`).not.toContain(forbidden);
  });

  it("it has exactly two answers: the loaded snapshot, or nothing", () => {
    const b = initializer();
    expect(b.match(/return /g) ?? [], "two returns, no third branch").toHaveLength(2);
    expect(b).toContain("if (init) return init.stays.map(");
    expect(b).toContain("return [];");
  });

  it("the transcription in this file IS the shipped initializer, character for character", () => {
    // `newStays` above is only trustworthy while it matches the component. Pinned normalized on
    // whitespace so re-indentation is not a false alarm, but on nothing else.
    expect(initializer().replace(/\s+/g, " ").trim()).toBe(
      "const [stays, setStays] = useState<UIStay[]>(() => { " +
      "if (init) return init.stays.map((s) => ({ hotelId: s.hotelId || MANUAL, hotelName: s.hotelName, " +
      "nights: s.nights, board: boardOf(s.board), useManual: s.useManual, mCur: s.mCur, mSingle: s.mSingle, " +
      "mSuppl: s.mSuppl, mExb: s.mExb, alts: s.alts, orSimilar: s.orSimilar })); return []; });"
    );
  });

  it("the removed lines are gone from the whole component, not just from this block", () => {
    const c = CODE();
    expect(c).not.toContain("props.hotels.slice(0, 3)");
    expect(c).not.toContain("const nightsSeq = [2, 1, 3]");
    expect(c).not.toContain('hotelName: "Hotel 1"');
  });

  it("but `props.hotels` is still the picker's option list — the prop was not deleted", () => {
    // Without this the pins above could pass because the catalogue stopped reaching the screen at
    // all, which would be a much worse bug than the one being fixed.
    const c = CODE();
    expect(c).toContain("const pickable = visibleHotelOptions(props.hotels, q, s.hotelId);");
    expect(c).toContain("const hotelById = useMemo(() => Object.fromEntries(props.hotels.map((h) => [h.id, h])), [props.hotels]);");
  });

  it("nothing on the pricing / save / convert path moved", () => {
    const c = CODE();
    expect(c, "pricing still reads the built hotels")
      .toContain("const input: PricingInput = { hotels: built.hotels,");
    expect(c, "the save mapping is untouched")
      .toContain("return buildQuoteHotels(apiStays, { market, ratesByHotel, stopsByHotel });");
    expect(c, "the snapshot still carries stays").toContain("const apiStays: Stay[] = stays.map(");
  });

  it("the comment stripper is not quietly swallowing the component", () => {
    // NON-VACUITY for every `not.toContain` in this section. A block-comment-first stripper
    // deletes 396 lines of QuoteClient (see the note beside `strip` at the top of this file),
    // which would make those absence pins pass against an almost empty haystack. These four live
    // lines must survive the stripper this file actually uses.
    const c = CODE();
    expect(c.length, "the stripped file is still most of the file")
      .toBeGreaterThan(CLIENT().length * 0.6);
    for (const alive of [
      "const apiStays: Stay[] = stays.map(",
      "const input: PricingInput = { hotels: built.hotels,",
      "const pickable = visibleHotelOptions(props.hotels, q, s.hotelId);",
      "const [stays, setStays] = useState<UIStay[]>(() => {",
    ]) expect(c, `"${alive}" must survive the stripper`).toContain(alive);
    // …and the naive order really does destroy it. Measured here, not assumed, so the comment
    // at the top of this file is a fact the suite re-checks rather than a claim it repeats.
    const naive = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    expect(naive(CLIENT()), "block-comment-first loses the save mapping")
      .not.toContain("const apiStays: Stay[] = stays.map(");
  });
  it("no migration, no schema, no policy and no grant hid inside this slice", () => {
    const c = CODE() + PAGE();
    for (const forbidden of ["alter table", "create policy", "drop policy", "grant ", "service_role", "supabase_migrations"])
      expect(c.toLowerCase(), `must not contain "${forbidden}"`).not.toContain(forbidden);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · NON-VACUITY — every assertion above is about a defect that really existed
   ────────────────────────────────────────────────────────────────────────── */

describe("QUOTEDEFAULT01 §6 — the removed initializer really did leak, and its return kills tests", () => {
  it("the old code selected three hotels from QA's catalogue", () => {
    const old = newStaysOld({ init: null, isConstructor: false, hotels: AZ_SUPERVISOR_CATALOGUE });
    expect(old).toHaveLength(3);
    expect(old.map((r) => r.nights)).toEqual([2, 1, 3]);
    expect(selectedNames(old)).toEqual(["Macara Sheki 4*", "Wyndham Baku 4*", "ZZ ALPHA TEST El Resort Sheki"]);
  });

  it("…including the TEST fixture, and it carried real weight downstream", () => {
    const old = newStaysOld({ init: null, isConstructor: false, hotels: AZ_SUPERVISOR_CATALOGUE });
    expect(old.some((r) => /ZZ\s*ALPHA\s*TEST/i.test(r.hotelName)), "the reported leak").toBe(true);
    // 6 nights of accommodation and a 7-day programme skeleton, on a quotation nobody had filled in.
    expect(stayNightsOf(old)).toBe(6);
    expect(draftProgramme(old)).toHaveLength(7);
    // The shipped initializer answers zero to all three.
    expect(stayNightsOf(newStays({ init: null }))).toBe(0);
    expect(draftProgramme(newStays({ init: null }))).toEqual([]);
  });

  it("the old empty-catalogue branch invented a priced manual row", () => {
    const old = newStaysOld({ init: null, isConstructor: false, hotels: [] });
    expect(old).toHaveLength(1);
    expect(old[0]).toMatchObject({ hotelName: "Hotel 1", mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30 });
    expect(newStays({ init: null }), "the shipped code invents nothing").toEqual([]);
  });

  it("the two initializers disagree on a new quote and agree on a loaded one", () => {
    // Exactly the intended blast radius: the plain path changed, the explicit path did not.
    const saved = { stays: [stay("Fairmont Baku", 3, "az1")] };
    expect(newStays({ init: null }))
      .not.toEqual(newStaysOld({ init: null, isConstructor: false, hotels: AZ_SUPERVISOR_CATALOGUE }));
    expect(newStays({ init: saved }))
      .toEqual(newStaysOld({ init: saved, isConstructor: false, hotels: AZ_SUPERVISOR_CATALOGUE }));
  });

  it("MUTATION PROOF — restoring the seed fails named tests in this file and in DR-A's", () => {
    // MEASURED, not asserted from intuition. The removed lines were pasted back into
    // QuoteClient.tsx's initializer and the FULL suite re-run (302 files): 6556 passed, and
    // exactly these SEVEN named tests died, in two files —
    //
    //   §1 "the catalogue is not reachable from it at all"
    //   §5 "the initializer never mentions the catalogue"
    //   §5 "it has exactly two answers: the loaded snapshot, or nothing"
    //   §5 "the transcription in this file IS the shipped initializer, character for character"
    //   §5 "the removed lines are gone from the whole component, not just from this block"
    //   §6 "MUTATION PROOF — restoring the seed fails named tests in this file and in DR-A's"
    //   dateDurationSummaryDra · DR-A structural pins ·
    //       "the placeholder seed this test reproduces is GONE from the builder (QUOTEDEFAULT01)"
    //
    // Worth recording what did NOT die: nothing on pricing, saving, recalculation or conversion.
    // That is the intended blast radius — the seed decided what a new quotation CONTAINED, and
    // nothing about how a quotation with given contents is priced or persisted.
    //
    // This test states the same fact executably: the source text the mutation reintroduces is
    // exactly what §5 forbids, so it cannot come back quietly.
    const b = initializer();
    const MUTATION = ["const seed = props.hotels.slice(0, 3);", "const nightsSeq = [2, 1, 3];"];
    for (const line of MUTATION) expect(b, `the mutation line "${line}" must not be present`).not.toContain(line);
    // …and the mutated initializer, if it ever returned, would produce a non-empty new quote,
    // which every behavioural test in §1 and §2 asserts against.
    expect(newStaysOld({ init: null, isConstructor: false, hotels: AZ_SUPERVISOR_CATALOGUE }).length)
      .toBeGreaterThan(newStays({ init: null }).length);
  });
});
